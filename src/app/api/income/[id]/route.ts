import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { recordStockMovement } from '@/lib/stock-movements';
import { isMissingColumnError } from '@/lib/db-errors';

const UpdateIncomeSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.')
    .optional(),
  discount_amount: z.coerce.number().nonnegative('Diskon tidak boleh negatif.').optional(),
  extra_fee_amount: z.coerce.number().nonnegative('Biaya tambahan tidak boleh negatif.').optional(),
  total_amount: z.coerce.number().nonnegative().optional(),
  raw_text: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        product_id: z.string().uuid().nullable().optional(),
        raw_item_name: z.string().trim().min(1, 'Nama produk wajib diisi.'),
        qty: z.coerce.number().positive('Jumlah harus lebih dari 0.'),
        unit_price: z.coerce.number().nonnegative('Harga satuan tidak boleh negatif.'),
        subtotal: z.coerce.number().nonnegative().optional(),
        is_unknown_product: z.boolean().default(false),
      })
    )
    .min(1, 'Minimal harus ada satu item penjualan.')
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'ID catatan penjualan tidak valid.' }, { status: 400 });
  }

  const supabase = await createClient();
  const logRes = await supabase
    .from('income_logs')
    .select(
      'id, date, image_url, raw_text, discount_amount, extra_fee_amount, total_amount, created_by, created_at, income_items(id, product_id, raw_item_name, qty, unit_price, subtotal, is_unknown_product)'
    )
    .eq('id', id)
    .maybeSingle();

  if (isMissingColumnError(logRes.error)) {
    const legacyRes = await supabase
      .from('income_logs')
      .select(
        'id, date, image_url, raw_text, total_amount, created_by, created_at, income_items(id, product_id, raw_item_name, qty, unit_price, subtotal, is_unknown_product)'
      )
      .eq('id', id)
      .maybeSingle();

    if (legacyRes.error || !legacyRes.data) {
      return NextResponse.json({ error: 'Catatan penjualan tidak ditemukan.' }, { status: 404 });
    }
    if (legacyRes.data.created_by !== profile.id && profile.role !== 'admin') {
      return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
    }
    return NextResponse.json({
      income_log: {
        ...legacyRes.data,
        discount_amount: 0,
        extra_fee_amount: 0,
      },
    });
  }

  const { data: log, error } = logRes;

  if (error || !log) {
    return NextResponse.json({ error: 'Catatan penjualan tidak ditemukan.' }, { status: 404 });
  }

  if (log.created_by !== profile.id && profile.role !== 'admin') {
    return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  }

  return NextResponse.json({ income_log: log });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'ID catatan penjualan tidak valid.' }, { status: 400 });
  }

  const supabase = await createClient();
  let existingRes = await supabase
    .from('income_logs')
    .select('id, date, created_by, discount_amount, extra_fee_amount')
    .eq('id', id)
    .maybeSingle();

  let legacyIncomeSchema = false;
  if (isMissingColumnError(existingRes.error)) {
    legacyIncomeSchema = true;
    const legacyExisting = await supabase
      .from('income_logs')
      .select('id, date, created_by')
      .eq('id', id)
      .maybeSingle();
    existingRes = {
      ...legacyExisting,
      data: legacyExisting.data
        ? { ...legacyExisting.data, discount_amount: 0, extra_fee_amount: 0 }
        : null,
    } as typeof existingRes;
  }

  const { data: existing, error: fetchError } = existingRes;

  if (fetchError || !existing) {
    return NextResponse.json(
      { error: 'Catatan penjualan tidak ditemukan.' },
      { status: 404 }
    );
  }

  if (existing.created_by !== profile.id && profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Anda hanya dapat mengubah catatan penjualan milik sendiri.' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = UpdateIncomeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data penjualan tidak valid.' },
      { status: 400 }
    );
  }

  const normalizedItems = parsed.data.items
    ? parsed.data.items.map((item) => ({
        ...item,
        subtotal: Math.round(Number(item.qty) * Number(item.unit_price)),
      }))
    : undefined;

  const discountAmount =
    parsed.data.discount_amount ?? Number(existing.discount_amount ?? 0);
  const extraFeeAmount =
    parsed.data.extra_fee_amount ?? Number(existing.extra_fee_amount ?? 0);

  let itemsSubtotal = 0;
  if (normalizedItems) {
    itemsSubtotal = normalizedItems.reduce((sum, it) => sum + it.subtotal, 0);
  } else {
    const { data: currentItems } = await supabase
      .from('income_items')
      .select('qty, unit_price, subtotal')
      .eq('income_log_id', id);
    itemsSubtotal = (currentItems ?? []).reduce(
      (sum, it) => sum + Number(it.subtotal ?? Number(it.qty ?? 0) * Number(it.unit_price ?? 0)),
      0
    );
  }

  const computedTotal = itemsSubtotal - discountAmount + extraFeeAmount;
  if (computedTotal < 0) {
    return NextResponse.json(
      { error: 'Total penjualan tidak boleh bernilai negatif. Kurangi nilai diskon terlebih dahulu.' },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {
    edited_by: profile.id,
    total_amount: computedTotal,
  };
  if (parsed.data.date !== undefined) updates.date = parsed.data.date;
  if (parsed.data.raw_text !== undefined) updates.raw_text = parsed.data.raw_text;
  if (!legacyIncomeSchema) {
    updates.discount_amount = discountAmount;
    updates.extra_fee_amount = extraFeeAmount;
  }

  const { data: updatedLog, error: updateError } = await supabase
    .from('income_logs')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (updateError || !updatedLog) {
    return NextResponse.json(
      { error: 'Gagal memperbarui catatan penjualan.' },
      { status: 500 }
    );
  }

  if (normalizedItems !== undefined) {
    const { data: oldItems } = await supabase
      .from('income_items')
      .select('product_id, qty')
      .eq('income_log_id', id);

    const stockDeltaByProduct = new Map<string, number>();
    for (const oldItem of oldItems ?? []) {
      if (!oldItem.product_id) continue;
      stockDeltaByProduct.set(
        oldItem.product_id,
        (stockDeltaByProduct.get(oldItem.product_id) ?? 0) + Number(oldItem.qty ?? 0)
      );
    }

    for (const newItem of normalizedItems) {
      if (!newItem.product_id) continue;
      stockDeltaByProduct.set(
        newItem.product_id,
        (stockDeltaByProduct.get(newItem.product_id) ?? 0) - Number(newItem.qty ?? 0)
      );
    }

    const { error: deleteItemsError } = await supabase
      .from('income_items')
      .delete()
      .eq('income_log_id', id);

    if (deleteItemsError) {
      return NextResponse.json(
        { error: 'Gagal memperbarui rincian item penjualan.' },
        { status: 500 }
      );
    }

    if (normalizedItems.length > 0) {
      const rows = normalizedItems.map((item) => ({
        income_log_id: id,
        product_id: item.product_id ?? null,
        raw_item_name: item.raw_item_name,
        qty: item.qty,
        unit_price: item.unit_price,
        subtotal: item.subtotal,
        is_unknown_product: item.is_unknown_product || !item.product_id,
      }));

      const { error: insertItemsError } = await supabase
        .from('income_items')
        .insert(rows);

      if (insertItemsError) {
        return NextResponse.json(
          { error: 'Gagal menyimpan ulang item penjualan.' },
          { status: 500 }
        );
      }
    }

    if (stockDeltaByProduct.size > 0) {
      const affectedIds = Array.from(stockDeltaByProduct.keys());
      const { data: affectedProducts } = await supabase
        .from('products')
        .select('id, stock')
        .in('id', affectedIds);

      for (const prod of affectedProducts ?? []) {
        const delta = stockDeltaByProduct.get(prod.id) ?? 0;
        if (delta === 0) continue;
        const stockBefore = Number(prod.stock ?? 0);
        const stockAfter = stockBefore + delta;
        await supabase
          .from('products')
          .update({ stock: stockAfter })
          .eq('id', prod.id);

        await recordStockMovement(supabase, {
          product_id: prod.id,
          user_id: existing.created_by,
          change_amount: delta,
          stock_before: stockBefore,
          stock_after: stockAfter,
          reason_type: 'sale_edit_adjustment',
          reference_id: id,
          note: `Penyesuaian ubah penjualan tanggal ${parsed.data.date ?? existing.date}`,
        });
      }
    }
  }

  return NextResponse.json({
    income_log: {
      ...updatedLog,
      discount_amount: discountAmount,
      extra_fee_amount: extraFeeAmount,
    },
  });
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
    return NextResponse.json({ error: 'ID catatan penjualan tidak valid.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('income_logs')
    .select('id, created_by')
    .eq('id', id)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json(
      { error: 'Catatan penjualan tidak ditemukan.' },
      { status: 404 }
    );
  }

  if (existing.created_by !== profile.id && profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Anda hanya dapat menghapus catatan penjualan milik sendiri.' },
      { status: 403 }
    );
  }

  // Kembalikan stok produk jualan sebelum menghapus catatan penjualan
  const { data: oldItems } = await supabase
    .from('income_items')
    .select('product_id, qty')
    .eq('income_log_id', id);

  const restoreByProduct = new Map<string, number>();
  for (const item of oldItems ?? []) {
    if (!item.product_id) continue;
    restoreByProduct.set(
      item.product_id,
      (restoreByProduct.get(item.product_id) ?? 0) + Number(item.qty ?? 0)
    );
  }

  const { error } = await supabase.from('income_logs').delete().eq('id', id);
  if (error) {
    return NextResponse.json(
      { error: 'Gagal menghapus catatan penjualan.' },
      { status: 500 }
    );
  }

  if (restoreByProduct.size > 0) {
    const productIds = Array.from(restoreByProduct.keys());
    const { data: productsData } = await supabase
      .from('products')
      .select('id, stock')
      .in('id', productIds);

    for (const prod of productsData ?? []) {
      const addBack = restoreByProduct.get(prod.id) ?? 0;
      if (addBack <= 0) continue;
      const stockBefore = Number(prod.stock ?? 0);
      const stockAfter = stockBefore + addBack;
      await supabase
        .from('products')
        .update({ stock: stockAfter })
        .eq('id', prod.id);

      await recordStockMovement(supabase, {
        product_id: prod.id,
        user_id: existing.created_by,
        change_amount: addBack,
        stock_before: stockBefore,
        stock_after: stockAfter,
        reason_type: 'sale_delete_restore',
        reference_id: id,
        note: 'Pengembalian stok dari hapus penjualan',
      });
    }
  }

  return NextResponse.json({ deleted: true, restored_products: restoreByProduct.size });
}
