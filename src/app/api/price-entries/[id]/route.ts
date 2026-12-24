import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const UpdatePriceEntrySchema = z.object({
  store_id: z.string().uuid().optional(),
  raw_product_name: z.string().trim().min(1, 'Nama bahan wajib diisi.').optional(),
  price: z.coerce.number().nonnegative().optional(),
  unit: z.string().trim().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'ID catatan harga tidak valid.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('price_entries')
    .select('id, created_by')
    .eq('id', id)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Catatan harga tidak ditemukan.' }, { status: 404 });
  }

  if (existing.created_by !== profile.id && profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Anda hanya dapat mengubah catatan harga milik sendiri.' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = UpdatePriceEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data catatan harga tidak valid.' },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.store_id !== undefined) updates.store_id = parsed.data.store_id;
  if (parsed.data.raw_product_name !== undefined) {
    updates.raw_product_name = parsed.data.raw_product_name;
  }
  if (parsed.data.price !== undefined) updates.price = parsed.data.price;
  if (parsed.data.unit !== undefined) updates.unit = parsed.data.unit;

  const { data, error } = await supabase
    .from('price_entries')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: 'Gagal memperbarui catatan harga bahan.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ entry: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'ID catatan harga tidak valid.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('price_entries')
    .select('id, created_by')
    .eq('id', id)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Catatan harga tidak ditemukan.' }, { status: 404 });
  }

  if (existing.created_by !== profile.id && profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Anda hanya dapat menghapus catatan harga milik sendiri.' },
      { status: 403 }
    );
  }

  const { error } = await supabase.from('price_entries').delete().eq('id', id);
  if (error) {
    return NextResponse.json(
      { error: 'Gagal menghapus catatan harga bahan.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ deleted: true });
}
