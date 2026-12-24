import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { recordStockMovement } from '@/lib/stock-movements';
import { isMissingColumnError } from '@/lib/db-errors';

const IncomeItemInputSchema = z.object({
  product_id: z.string().uuid().nullable().optional(),
  raw_item_name: z.string().trim().min(1, 'Nama produk wajib diisi.'),
  qty: z.coerce.number().positive('Jumlah terjual harus lebih dari 0.'),
  unit_price: z.coerce.number().nonnegative(),
  subtotal: z.coerce.number().nonnegative().optional(),
  is_unknown_product: z.boolean().default(false),
});

const CommitIncomeSchema = z.object({
  ai_log_id: z.string().uuid().nullable().optional(),
  image_url: z.string().nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.'),
  raw_text: z.string().nullable().optional(),
  discount_amount: z.coerce.number().nonnegative('Diskon tidak boleh negatif.').default(0),
  extra_fee_amount: z.coerce.number().nonnegative('Biaya tambahan tidak boleh negatif.').default(0),
  total_amount: z.coerce.number().nonnegative().optional(),
  ai_original_json: z.record(z.string(), z.unknown()).nullable().optional(),
  items: z.array(IncomeItemInputSchema).min(1, 'Minimal harus ada satu item penjualan.'),
});

function computeItemsEdited(
  submittedItems: Array<z.infer<typeof IncomeItemInputSchema>>,
  aiOriginalJson: Record<string, unknown> | null | undefined
): number {
  const originalRaw = Array.isArray(aiOriginalJson?.items)
    ? aiOriginalJson.items
    : [];

  if (originalRaw.length === 0) return 0;

  const maxLen = Math.max(submittedItems.length, originalRaw.length);
  let edited = 0;

  for (let i = 0; i < maxLen; i++) {
    const sub = submittedItems[i];
    const orig = originalRaw[i] as Record<string, unknown> | undefined;

    if (!sub || !orig) {
      edited += 1;
      continue;
    }

    const origName = String(orig.raw_item_name ?? '').trim();
    const origQty = Number(orig.qty ?? 0);
    const origUnitPrice = Number(orig.unit_price ?? 0);
    const origSubtotal = Number(orig.subtotal ?? 0);

    if (
      sub.raw_item_name.trim() !== origName ||
      Number(sub.qty) !== origQty ||
      Number(sub.unit_price) !== origUnitPrice ||
      Number(sub.subtotal) !== origSubtotal
    ) {
      edited += 1;
    }
  }

  return edited;
}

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

  const parsed = CommitIncomeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data penjualan tidak valid.' },
      { status: 400 }
    );
  }

  const {
    ai_log_id,
    image_url,
    date,
    raw_text,
    discount_amount,
    extra_fee_amount,
    ai_original_json,
    items,
  } = parsed.data;

  const normalizedItems = items.map((item) => {
    const subtotal = Math.round(Number(item.qty) * Number(item.unit_price));
    return { ...item, subtotal };
  });

  const itemsSubtotal = normalizedItems.reduce((sum, item) => sum + item.subtotal, 0);
  const computedTotal = itemsSubtotal - discount_amount + extra_fee_amount;

  if (computedTotal < 0) {
    return NextResponse.json(
      { error: 'Total penjualan tidak boleh bernilai negatif. Kurangi nilai diskon terlebih dahulu.' },
      { status: 400 }
    );
  }

  const persistedImageUrl =
    image_url && !image_url.startsWith('data:') ? image_url : null;

  const supabase = await createClient();

  let logRes = await supabase
    .from('income_logs')
    .insert({
      date,
      image_url: persistedImageUrl,
      raw_text: raw_text ?? null,
      discount_amount,
      extra_fee_amount,
      total_amount: computedTotal,
      status: 'verified',
      created_by: profile.id,
      ai_original_json: ai_original_json ?? null,
    })
    .select('id')
    .single();

  if (isMissingColumnError(logRes.error)) {
    logRes = await supabase
      .from('income_logs')
      .insert({
        date,
        image_url: persistedImageUrl,
        raw_text: raw_text ?? null,
        total_amount: computedTotal,
        status: 'verified',
        created_by: profile.id,
        ai_original_json: ai_original_json ?? null,
      })
      .select('id')
      .single();
  }

  const { data: createdLog, error: logError } = logRes;

  if (logError || !createdLog) {
    return NextResponse.json(
      { error: 'Gagal menyimpan catatan penjualan.' },
      { status: 500 }
    );
  }

  const itemRows = normalizedItems.map((item) => ({
    income_log_id: createdLog.id,
    product_id: item.product_id ?? null,
    raw_item_name: item.raw_item_name,
    qty: item.qty,
    unit_price: item.unit_price,
    subtotal: item.subtotal,
    is_unknown_product: item.is_unknown_product || !item.product_id,
  }));

  const { error: itemsError } = await supabase
    .from('income_items')
    .insert(itemRows);

  if (itemsError) {
    await supabase.from('income_logs').delete().eq('id', createdLog.id);
    return NextResponse.json(
      { error: 'Gagal menyimpan rincian barang terjual.' },
      { status: 500 }
    );
  }

  // Kurangi stok otomatis untuk setiap produk jualan toko yang terjual
  const qtyByProductId = new Map<string, number>();
  for (const item of items) {
    if (!item.product_id) continue;
    qtyByProductId.set(
      item.product_id,
      (qtyByProductId.get(item.product_id) ?? 0) + Number(item.qty)
    );
  }

  const updatedStocks: Array<{ product_id: string; name: string; stock: number }> = [];
  if (qtyByProductId.size > 0) {
    const productIds = Array.from(qtyByProductId.keys());
    const { data: ownedProducts } = await supabase
      .from('products')
      .select('id, name, stock')
      .eq('owner_id', profile.id)
      .in('id', productIds);

    for (const prod of ownedProducts ?? []) {
      const soldQty = qtyByProductId.get(prod.id) ?? 0;
      const stockBefore = Number(prod.stock ?? 0);
      const nextStock = stockBefore - soldQty;
      const { data: updatedProd } = await supabase
        .from('products')
        .update({ stock: nextStock })
        .eq('id', prod.id)
        .select('id, name, stock')
        .maybeSingle();

      if (updatedProd) {
        await recordStockMovement(supabase, {
          product_id: updatedProd.id,
          user_id: profile.id,
          change_amount: -soldQty,
          stock_before: stockBefore,
          stock_after: Number(updatedProd.stock ?? nextStock),
          reason_type: 'sale_deduction',
          reference_id: createdLog.id,
          note: `Penjualan tanggal ${date}`,
        });
        updatedStocks.push({
          product_id: updatedProd.id,
          name: updatedProd.name,
          stock: Number(updatedProd.stock ?? nextStock),
        });
      }
    }
  }

  const itemsEdited = computeItemsEdited(normalizedItems, ai_original_json);

  if (ai_log_id) {
    await supabase
      .from('ai_logs')
      .update({ items_edited: itemsEdited })
      .eq('id', ai_log_id);
  }

  return NextResponse.json({
    income_log_id: createdLog.id,
    total_amount: computedTotal,
    discount_amount,
    extra_fee_amount,
    items_edited: itemsEdited,
    updated_stocks: updatedStocks,
  });
}
