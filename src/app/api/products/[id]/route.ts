import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { recordStockMovement } from '@/lib/stock-movements';

const UpdateProductSchema = z.object({
  name: z.string().trim().min(1, 'Nama produk wajib diisi.').optional(),
  aliases: z.array(z.string().trim().min(1)).optional(),
  unit: z.string().trim().min(1, 'Satuan wajib diisi.').optional(),
  stock: z.coerce.number().optional(),
  stock_delta: z.coerce.number().optional(),
  stock_note: z.string().trim().max(240).optional(),
  default_price: z.coerce.number().nonnegative().nullable().optional(),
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
    return NextResponse.json({ error: 'ID produk tidak valid.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = UpdateProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data produk tidak valid.' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('products')
    .select('id, owner_id, stock')
    .eq('id', id)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Produk tidak ditemukan.' }, { status: 404 });
  }

  if (existing.owner_id && existing.owner_id !== profile.id && profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Anda hanya dapat mengubah produk di toko sendiri.' },
      { status: 403 }
    );
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.aliases !== undefined) updates.aliases = parsed.data.aliases;
  if (parsed.data.unit !== undefined) updates.unit = parsed.data.unit;
  if (parsed.data.default_price !== undefined) {
    updates.default_price = parsed.data.default_price;
  }
  if (parsed.data.stock !== undefined) {
    updates.stock = parsed.data.stock;
  } else if (parsed.data.stock_delta !== undefined) {
    updates.stock = Number(existing.stock ?? 0) + Number(parsed.data.stock_delta);
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: 'Tidak ada perubahan yang dikirim.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', id)
    .select('id, owner_id, name, aliases, unit, stock, default_price, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: 'Gagal memperbarui produk.' },
      { status: 500 }
    );
  }

  const stockBefore = Number(existing.stock ?? 0);
  const stockAfter = Number(data.stock ?? stockBefore);
  const delta = stockAfter - stockBefore;
  if (delta !== 0) {
    await recordStockMovement(supabase, {
      product_id: data.id,
      user_id: existing.owner_id ?? profile.id,
      change_amount: delta,
      stock_before: stockBefore,
      stock_after: stockAfter,
      reason_type: 'manual_adjustment',
      note:
        parsed.data.stock_note ||
        (delta > 0 ? 'Penambahan stok manual' : 'Pengurangan stok manual'),
    });
  }

  revalidatePath('/master');
  revalidatePath('/income/scan');

  return NextResponse.json({ product: data });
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
    return NextResponse.json({ error: 'ID produk tidak valid.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('products')
    .select('id, owner_id')
    .eq('id', id)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Produk tidak ditemukan.' }, { status: 404 });
  }

  if (existing.owner_id && existing.owner_id !== profile.id && profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Anda hanya dapat menghapus produk di toko sendiri.' },
      { status: 403 }
    );
  }

  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) {
    return NextResponse.json(
      { error: 'Gagal menghapus produk.' },
      { status: 500 }
    );
  }

  revalidatePath('/master');
  revalidatePath('/income/scan');

  return NextResponse.json({ deleted: true });
}
