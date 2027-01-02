import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { today } from '@/lib/cashflow';
import { OWNER_COLUMN, type Table } from '@/lib/agent/tools';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// Kolom yang boleh ditulis agen. Di luar daftar ini ditolak.
const ALLOWED: Record<Table, string[]> = {
  products: ['name', 'unit', 'stock', 'default_price'],
  stores: ['name', 'contact', 'location'],
  price_entries: ['raw_product_name', 'price', 'unit', 'store_id'],
};

interface Payload {
  out?: { product_id: string; qty: number; reason: string | null };
  purchase?: { product_id: string; supplier: string; qty: number; satuan_beli: string; isi_per_satuan: number; harga_per_satuan: number };
  table?: Table;
  target_id?: string;
  values?: Record<string, unknown>;
  changes?: { field: string; before: unknown; after: unknown }[];
  contact?: string | null;
  message?: string;
}

type Client = Awaited<ReturnType<typeof createClient>>;

function pick(table: Table, values: Record<string, unknown>) {
  if (!ALLOWED[table] || Object.keys(values).some((k) => !ALLOWED[table].includes(k))) {
    throw new Error('Perubahan tidak diizinkan.');
  }
  return values;
}

async function execute(supabase: Client, userId: string, type: string, p: Payload) {
  if (type === 'kirim_pesanan') {
    const digits = (p.contact ?? '').replace(/\D/g, '').replace(/^0/, '62');
    const phone = digits.length >= 10 ? digits : '';
    return { url: `https://wa.me/${phone}?text=${encodeURIComponent(p.message ?? '')}` };
  }

  if (type === 'jual_stok' || type === 'stok_keluar') {
    const d = p.out!;
    const { error } = await supabase.rpc('record_stock_out', {
      p_product: d.product_id, p_qty: d.qty, p_date: today(), p_reason: d.reason,
    });
    if (error) throw new Error(error.message);
    return { done: true };
  }

  if (type === 'beli_stok') {
    const d = p.purchase!;
    const { error } = await supabase.rpc('record_purchase', {
      p_product: d.product_id, p_supplier: d.supplier, p_qty: d.qty, p_unit: d.satuan_beli,
      p_content: d.isi_per_satuan, p_price: d.harga_per_satuan, p_date: today(),
    });
    if (error) throw new Error(error.message);
    return { done: true };
  }

  if (type === 'hapus_harga') {
    const { data } = await supabase.from('price_entries').delete()
      .eq('id', p.target_id!).eq('created_by', userId).select('id').maybeSingle();
    if (!data) throw new Error('Data sudah tidak ada.');
    return { done: true };
  }

  const table = p.table!;
  if (type === 'tambah_data') {
    const values = pick(table, p.values!);
    if (table === 'price_entries') {
      const { data } = await supabase.from('stores').select('id')
        .eq('id', values.store_id as string).eq('owner_id', userId).maybeSingle();
      if (!data) throw new Error('Supplier tidak ditemukan.');
    }
    const { data, error } = await supabase.from(table)
      .insert({ ...values, [OWNER_COLUMN[table]]: userId }).select('id').single();
    if (error) throw new Error('Data gagal ditambahkan.');
    if (table === 'products' && Number(values.stock) > 0) {
      await supabase.from('stock_movements').insert({
        product_id: data.id, user_id: userId, change_amount: values.stock,
        stock_before: 0, stock_after: values.stock, reason_type: 'initial_stock', note: 'Ditambah lewat asisten',
      });
    }
    return { done: true };
  }

  if (type !== 'ubah_data') throw new Error('Jenis aksi tidak dikenal.');
  const { data: current } = await supabase.from(table).select('*')
    .eq('id', p.target_id!).eq(OWNER_COLUMN[table], userId).maybeSingle();
  if (!current) throw new Error('Data sudah tidak ada.');
  const row = current as Record<string, unknown>;
  // Tolak draf basi: nilai di database harus masih sama seperti saat diajukan.
  if (p.changes!.some((c) => String(row[c.field] ?? '') !== String(c.before ?? ''))) {
    throw new Error('Data sudah berubah sejak draf dibuat. Minta asisten membuat draf baru.');
  }
  const values = pick(table, Object.fromEntries(p.changes!.map((c) => [c.field, c.after])));
  const { data, error } = await supabase.from(table).update(values)
    .eq('id', p.target_id!).eq(OWNER_COLUMN[table], userId).select('id').maybeSingle();
  if (error || !data) throw new Error('Data gagal diubah.');

  if (table === 'products' && values.stock !== undefined) {
    await supabase.from('stock_movements').insert({
      product_id: p.target_id, user_id: userId,
      change_amount: Number(values.stock) - Number(row.stock),
      stock_before: row.stock, stock_after: values.stock,
      reason_type: 'manual_adjustment', note: 'Diubah lewat asisten',
    });
  }
  return { done: true };
}

// Satu-satunya tempat aksi dijalankan, dan hanya atas keputusan pemilik.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const profile = await requireUser();
  if (profile instanceof NextResponse) return profile;
  const { id } = await params;
  const parsed = z.object({ approve: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success || !z.string().uuid().safeParse(id).success) return fail('Permintaan tidak valid.', 400);

  const supabase = await createClient();
  // Klaim atomik: klik ganda tidak menjalankan aksi dua kali.
  const { data: action } = await supabase.from('agent_actions')
    .update({ status: parsed.data.approve ? 'approved' : 'rejected', decided_at: new Date().toISOString() })
    .eq('id', id).eq('owner_id', profile.id).eq('status', 'pending')
    .select('type, payload').maybeSingle();
  if (!action) return fail('Draf tidak ditemukan atau sudah diputuskan.', 409);
  if (!parsed.data.approve) return NextResponse.json({ ok: true });

  try {
    const result = await execute(supabase, profile.id, action.type, action.payload as Payload);
    await supabase.from('agent_actions').update({ result }).eq('id', id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Aksi gagal.';
    await supabase.from('agent_actions').update({ status: 'failed', result: { error: message } }).eq('id', id);
    return fail(message, 409);
  }
}