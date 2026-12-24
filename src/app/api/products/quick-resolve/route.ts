import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { normalize } from '@/lib/matcher';

const QuickResolveSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('create'),
    name: z.string().trim().min(1, 'Nama produk wajib diisi.'),
    unit: z.string().trim().min(1, 'Satuan wajib diisi.'),
    stock: z.coerce.number().optional().default(0),
    default_price: z.coerce.number().nonnegative().nullable().optional(),
    raw_item_name: z.string().trim().min(1),
  }),
  z.object({
    mode: z.literal('alias'),
    product_id: z.string().uuid('Produk tidak valid.'),
    raw_item_name: z.string().trim().min(1),
  }),
]);

export async function POST(request: Request) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) {
    return authResult;
  }
  const profile = authResult;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = QuickResolveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data tidak valid.' },
      { status: 400 }
    );
  }

  const supabase = await createClient();

  if (parsed.data.mode === 'create') {
    const { name, unit, stock, default_price, raw_item_name } = parsed.data;
    const aliases =
      normalize(raw_item_name) !== normalize(name) ? [raw_item_name] : [];

    const { data, error } = await supabase
      .from('products')
      .insert({
        owner_id: profile.id,
        name,
        unit,
        stock,
        default_price: default_price ?? null,
        aliases,
      })
      .select('id, owner_id, name, unit, stock, default_price, aliases')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: 'Gagal menambahkan produk baru ke toko.' },
        { status: 500 }
      );
    }

    revalidatePath('/master');
    revalidatePath('/income/scan');

    return NextResponse.json({ product: data });
  }

  const { product_id, raw_item_name } = parsed.data;
  const { data: existing, error: fetchError } = await supabase
    .from('products')
    .select('id, owner_id, name, unit, stock, default_price, aliases')
    .eq('id', product_id)
    .eq('owner_id', profile.id)
    .single();

  if (fetchError || !existing) {
    return NextResponse.json(
      { error: 'Produk toko tidak ditemukan.' },
      { status: 404 }
    );
  }

  const currentAliases: string[] = Array.isArray(existing.aliases)
    ? existing.aliases
    : [];
  const normalizedTarget = normalize(raw_item_name);
  const alreadyExists =
    normalize(existing.name) === normalizedTarget ||
    currentAliases.some((a) => normalize(a) === normalizedTarget);

  const nextAliases = alreadyExists
    ? currentAliases
    : [...currentAliases, raw_item_name];

  const { data: updated, error: updateError } = await supabase
    .from('products')
    .update({ aliases: nextAliases })
    .eq('id', product_id)
    .select('id, owner_id, name, unit, stock, default_price, aliases')
    .single();

  if (updateError || !updated) {
    return NextResponse.json(
      { error: 'Gagal memperbarui alias produk.' },
      { status: 500 }
    );
  }

  revalidatePath('/master');
  revalidatePath('/income/scan');

  return NextResponse.json({ product: updated });
}
