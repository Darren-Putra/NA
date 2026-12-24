import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const QuerySchema = z.object({
  productId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
});

export async function GET(request: Request) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const { searchParams } = new URL(request.url);
  const rawProductId = searchParams.get('productId')?.trim() || undefined;
  const parsed = QuerySchema.safeParse({
    productId: rawProductId,
    page: searchParams.get('page') ?? undefined,
    pageSize: searchParams.get('pageSize') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Parameter pencarian riwayat mutasi stok tidak valid.' },
      { status: 400 }
    );
  }

  const { productId, page, pageSize } = parsed.data;
  const offset = (page - 1) * pageSize;

  const supabase = await createClient();
  let query = supabase
    .from('stock_movements')
    .select(
      'id, product_id, user_id, change_amount, stock_before, stock_after, reason_type, reference_id, note, created_at, products(name, unit)',
      { count: 'exact' }
    )
    .eq('user_id', profile.id)
    .order('created_at', { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (productId) {
    query = query.eq('product_id', productId);
  }

  const { data, count, error } = await query;

  if (error) {
    if (error.code === 'PGRST205' || error.code === '42P01') {
      return NextResponse.json({
        items: [],
        totalCount: 0,
        page,
        pageSize,
        migrationPending: true,
      });
    }
    return NextResponse.json(
      { error: 'Gagal memuat riwayat mutasi stok.' },
      { status: 500 }
    );
  }

  const items = (data ?? []).map((row) => {
    const prodRel = Array.isArray(row.products) ? row.products[0] : row.products;
    return {
      id: row.id,
      product_id: row.product_id,
      user_id: row.user_id,
      change_amount: Number(row.change_amount ?? 0),
      stock_before: Number(row.stock_before ?? 0),
      stock_after: Number(row.stock_after ?? 0),
      reason_type: row.reason_type,
      reference_id: row.reference_id,
      note: row.note,
      created_at: row.created_at,
      product_name: prodRel?.name ?? 'Produk',
      product_unit: prodRel?.unit ?? 'pcs',
    };
  });

  return NextResponse.json({
    items,
    totalCount: count ?? items.length,
    page,
    pageSize,
  });
}
