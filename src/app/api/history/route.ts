import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { buildCsv } from '@/lib/csv';
import { isMissingColumnError } from '@/lib/db-errors';

const DateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const HistoryQuerySchema = z.object({
  type: z.enum(['income', 'price']).default('income'),
  from: DateString.optional(),
  to: DateString.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(15),
  format: z.enum(['json', 'csv']).default('json'),
});

export async function GET(request: Request) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const { searchParams } = new URL(request.url);
  const parsed = HistoryQuerySchema.safeParse({
    type: searchParams.get('type') ?? undefined,
    from: searchParams.get('from')?.trim() || undefined,
    to: searchParams.get('to')?.trim() || undefined,
    page: searchParams.get('page') ?? undefined,
    pageSize: searchParams.get('pageSize') ?? undefined,
    format: searchParams.get('format') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Parameter filter riwayat tidak valid.' },
      { status: 400 }
    );
  }

  const { type, from, to, page, pageSize, format } = parsed.data;
  const supabase = await createClient();

  if (type === 'income') {
    const buildIncomeQuery = (includeAdjustments: boolean) => {
      const cols = includeAdjustments
        ? 'id, date, discount_amount, extra_fee_amount, total_amount, created_at, income_items(id, product_id, raw_item_name, qty, unit_price, subtotal)'
        : 'id, date, total_amount, created_at, income_items(id, product_id, raw_item_name, qty, unit_price, subtotal)';

      let q = supabase
        .from('income_logs')
        .select(cols, { count: 'exact' })
        .eq('created_by', profile.id)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });

      if (from) q = q.gte('date', from);
      if (to) q = q.lte('date', to);

      if (format === 'csv') {
        q = q.limit(5000);
      } else {
        const offset = (page - 1) * pageSize;
        q = q.range(offset, offset + pageSize - 1);
      }

      return q;
    };

    let res = await buildIncomeQuery(true);
    if (isMissingColumnError(res.error)) {
      res = await buildIncomeQuery(false);
    }

    if (res.error) {
      return NextResponse.json(
        { error: 'Gagal memuat riwayat penjualan.' },
        { status: 500 }
      );
    }

    const rawRows = (res.data ?? []) as unknown as Array<{
      id: string;
      date: string;
      discount_amount?: number | null;
      extra_fee_amount?: number | null;
      total_amount: number | null;
      created_at: string;
      income_items?: Array<{
        id: string;
        product_id: string | null;
        raw_item_name: string;
        qty: number;
        unit_price: number;
        subtotal: number;
      }>;
    }>;

    const items = rawRows.map((row) => {
      const itemsRel = Array.isArray(row.income_items) ? row.income_items : [];
      const summaryParts = itemsRel
        .slice(0, 3)
        .map((it) => `${it.raw_item_name} (${it.qty})`);
      if (itemsRel.length > 3) {
        summaryParts.push(`+${itemsRel.length - 3} lainnya`);
      }

      const normalizedItems = itemsRel.map((it) => ({
        id: it.id,
        product_id: it.product_id ?? null,
        raw_item_name: it.raw_item_name,
        qty: Number(it.qty ?? 0),
        unit_price: Number(it.unit_price ?? 0),
        subtotal: Number(it.subtotal ?? 0),
      }));

      return {
        id: row.id,
        date: row.date,
        discount_amount: Number(row.discount_amount ?? 0),
        extra_fee_amount: Number(row.extra_fee_amount ?? 0),
        total_amount: Number(row.total_amount ?? 0),
        item_summary: summaryParts.join(', ') || 'Tanpa rincian barang',
        items: normalizedItems,
        created_at: row.created_at,
      };
    });

    if (format === 'csv') {
      const headers = [
        'Tanggal',
        'Rincian Produk',
        'Subtotal Item (Rp)',
        'Diskon (Rp)',
        'Biaya Tambahan (Rp)',
        'Total Penjualan (Rp)',
        'Waktu Catat',
      ];
      const csvRows = items.map((row) => {
        const itemsSubtotal = row.items.reduce((sum, it) => sum + it.subtotal, 0);
        const fullSummary = row.items
          .map((it) => `${it.raw_item_name} x${it.qty}`)
          .join('; ');
        return [
          row.date,
          fullSummary || 'Tanpa rincian barang',
          itemsSubtotal,
          row.discount_amount,
          row.extra_fee_amount,
          row.total_amount,
          row.created_at,
        ];
      });

      const csv = buildCsv(headers, csvRows);
      const suffix = from || to ? `${from ?? 'awal'}_${to ?? 'akhir'}` : 'semua';
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="riwayat-penjualan-${suffix}.csv"`,
        },
      });
    }

    return NextResponse.json({
      items,
      totalCount: res.count ?? items.length,
      page,
      pageSize,
    });
  }

  // type === 'price'
  let priceQuery = supabase
    .from('price_entries')
    .select(
      'id, raw_product_name, price, unit, is_price_anomaly, recorded_at, stores(name)',
      { count: 'exact' }
    )
    .eq('created_by', profile.id)
    .order('recorded_at', { ascending: false });

  if (from) priceQuery = priceQuery.gte('recorded_at', `${from}T00:00:00.000Z`);
  if (to) priceQuery = priceQuery.lte('recorded_at', `${to}T23:59:59.999Z`);

  if (format === 'csv') {
    priceQuery = priceQuery.limit(5000);
  } else {
    const offset = (page - 1) * pageSize;
    priceQuery = priceQuery.range(offset, offset + pageSize - 1);
  }

  const { data: priceData, count: priceCount, error: priceError } = await priceQuery;

  if (priceError) {
    return NextResponse.json(
      { error: 'Gagal memuat riwayat harga bahan.' },
      { status: 500 }
    );
  }

  const priceItems = (priceData ?? []).map((row) => {
    const storeRel = Array.isArray(row.stores) ? row.stores[0] : row.stores;
    return {
      id: row.id,
      raw_product_name: row.raw_product_name,
      price: Number(row.price ?? 0),
      unit: row.unit,
      is_price_anomaly: Boolean(row.is_price_anomaly),
      recorded_at: row.recorded_at,
      store_name: storeRel?.name ?? 'Supplier',
    };
  });

  if (format === 'csv') {
    const headers = [
      'Tanggal Catat',
      'Nama Bahan',
      'Supplier',
      'Harga Beli (Rp)',
      'Satuan',
      'Status Harga',
    ];
    const csvRows = priceItems.map((row) => [
      row.recorded_at.slice(0, 10),
      row.raw_product_name,
      row.store_name,
      row.price,
      row.unit || 'pcs',
      row.is_price_anomaly ? 'Selisih Tinggi' : 'Normal',
    ]);
    const csv = buildCsv(headers, csvRows);
    const suffix = from || to ? `${from ?? 'awal'}_${to ?? 'akhir'}` : 'semua';
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="riwayat-harga-bahan-${suffix}.csv"`,
      },
    });
  }

  return NextResponse.json({
    items: priceItems,
    totalCount: priceCount ?? priceItems.length,
    page,
    pageSize,
  });
}
