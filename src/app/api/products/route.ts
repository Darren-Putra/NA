import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { recordStockMovement } from '@/lib/stock-movements';
import { isMissingColumnError } from '@/lib/db-errors';
import { findSimilarProducts, normalize } from '@/lib/matcher';

const CreateProductSchema = z.object({
  name: z.string().trim().min(1, 'Nama produk wajib diisi.'),
  aliases: z.array(z.string().trim().min(1)).optional().default([]),
  unit: z.string().trim().min(1, 'Satuan wajib diisi.').default('pcs'),
  stock: z.coerce.number().default(0),
  default_price: z.coerce.number().nonnegative().nullable().optional(),
  force_create: z.boolean().optional().default(false),
  merge_into_product_id: z.string().uuid().optional(),
});

export async function GET() {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .select('id, owner_id, name, aliases, unit, stock, default_price, created_at')
    .eq('owner_id', profile.id)
    .order('name', { ascending: true });

  if (isMissingColumnError(error)) {
    const { data: legacyData, error: legacyErr } = await supabase
      .from('products')
      .select('id, name, aliases, unit, default_price, created_at')
      .order('name', { ascending: true });

    if (legacyErr) {
      return NextResponse.json(
        { error: 'Gagal memuat daftar produk toko.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      products: (legacyData ?? []).map((p) => ({
        ...p,
        owner_id: null,
        stock: 0,
      })),
    });
  }

  if (error) {
    return NextResponse.json(
      { error: 'Gagal memuat daftar produk toko.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ products: data ?? [] });
}

export async function POST(request: Request) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = CreateProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data produk tidak valid.' },
      { status: 400 }
    );
  }

  const supabase = await createClient();

  // Merge stock into an existing product when confirmed by user
  if (parsed.data.merge_into_product_id) {
    const { data: target, error: targetError } = await supabase
      .from('products')
      .select('id, owner_id, name, aliases, unit, stock, default_price, created_at')
      .eq('id', parsed.data.merge_into_product_id)
      .eq('owner_id', profile.id)
      .maybeSingle();

    if (targetError || !target) {
      return NextResponse.json(
        { error: 'Produk tujuan untuk penggabungan stok tidak ditemukan.' },
        { status: 404 }
      );
    }

    const stockBefore = Number(target.stock ?? 0);
    const addedStock = Number(parsed.data.stock ?? 0);
    const stockAfter = stockBefore + addedStock;

    const existingAliases = Array.isArray(target.aliases) ? target.aliases : [];
    const seen = new Set([
      normalize(target.name),
      ...existingAliases.map((a) => normalize(a)),
    ]);
    const nextAliases = [...existingAliases];
    for (const alias of parsed.data.aliases) {
      const norm = normalize(alias);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        nextAliases.push(alias);
      }
    }

    const updatePayload: Record<string, unknown> = {
      stock: stockAfter,
      aliases: nextAliases,
    };
    if (parsed.data.default_price !== undefined && parsed.data.default_price !== null) {
      updatePayload.default_price = parsed.data.default_price;
    }

    const { data: updated, error: updateError } = await supabase
      .from('products')
      .update(updatePayload)
      .eq('id', target.id)
      .select('id, owner_id, name, aliases, unit, stock, default_price, created_at')
      .single();

    if (updateError || !updated) {
      return NextResponse.json(
        { error: 'Gagal menambahkan stok ke produk yang sudah ada.' },
        { status: 500 }
      );
    }

    if (addedStock !== 0) {
      await recordStockMovement(supabase, {
        product_id: updated.id,
        user_id: profile.id,
        change_amount: addedStock,
        stock_before: stockBefore,
        stock_after: stockAfter,
        reason_type: 'manual_adjustment',
        note: 'Penambahan stok ke produk yang sudah ada',
      });
    }

    revalidatePath('/master');
    revalidatePath('/income/scan');

    return NextResponse.json({
      product: updated,
      merged: true,
      added_stock: addedStock,
    });
  }

  // Guard against accidental duplicate names unless user explicitly confirmed force_create
  if (!parsed.data.force_create) {
    const { data: existingList, error: existingErr } = await supabase
      .from('products')
      .select('id, owner_id, name, aliases, unit, stock, default_price, created_at')
      .eq('owner_id', profile.id);

    if (!existingErr && existingList && existingList.length > 0) {
      const matches = findSimilarProducts(
        parsed.data.name,
        existingList.map((p) => ({
          ...p,
          aliases: Array.isArray(p.aliases) ? p.aliases : [],
          stock: Number(p.stock ?? 0),
          default_price: p.default_price !== null ? Number(p.default_price) : null,
        })),
        { threshold: 0.78, limit: 3 }
      );

      const hasExactOrAlias = matches.some(
        (m) => m.match_type === 'exact' || m.match_type === 'alias'
      );

      if (hasExactOrAlias) {
        return NextResponse.json(
          {
            error: `Produk "${matches[0].product.name}" sudah ada di daftar toko Anda.`,
            code: 'SIMILAR_PRODUCT_EXISTS',
            matches,
          },
          { status: 409 }
        );
      }
    }
  }

  const { data, error } = await supabase
    .from('products')
    .insert({
      owner_id: profile.id,
      name: parsed.data.name,
      aliases: parsed.data.aliases,
      unit: parsed.data.unit,
      stock: parsed.data.stock,
      default_price: parsed.data.default_price ?? null,
    })
    .select('id, owner_id, name, aliases, unit, stock, default_price, created_at')
    .single();

  if (isMissingColumnError(error)) {
    const { data: legacyData, error: legacyErr } = await supabase
      .from('products')
      .insert({
        name: parsed.data.name,
        aliases: parsed.data.aliases,
        unit: parsed.data.unit,
        default_price: parsed.data.default_price ?? null,
      })
      .select('id, name, aliases, unit, default_price, created_at')
      .single();

    if (legacyErr || !legacyData) {
      return NextResponse.json(
        { error: 'Gagal menambahkan produk ke toko.' },
        { status: 500 }
      );
    }

    revalidatePath('/master');
    revalidatePath('/income/scan');

    return NextResponse.json(
      { product: { ...legacyData, owner_id: profile.id, stock: parsed.data.stock } },
      { status: 201 }
    );
  }

  if (error || !data) {
    return NextResponse.json(
      { error: 'Gagal menambahkan produk ke toko.' },
      { status: 500 }
    );
  }

  const initialStock = Number(data.stock ?? 0);
  if (initialStock > 0) {
    await recordStockMovement(supabase, {
      product_id: data.id,
      user_id: profile.id,
      change_amount: initialStock,
      stock_before: 0,
      stock_after: initialStock,
      reason_type: 'initial_stock',
      note: 'Stok awal saat produk ditambahkan',
    });
  }

  revalidatePath('/master');
  revalidatePath('/income/scan');

  return NextResponse.json({ product: data, merged: false }, { status: 201 });
}
