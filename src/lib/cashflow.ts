import type { SupabaseClient } from '@supabase/supabase-js';
import { matchProduct } from '@/lib/matcher';

export interface CashRow { id?: string; date: string; type: 'masuk' | 'keluar'; category: string; note: string; amount: number; stock_qty?: number | null }

async function all<T>(query: (from: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(from);
    if (error || !data) throw new Error('Gagal membaca data kas. Sudah menjalankan schema.sql?');
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

/** Kas = penjualan tercatat + catatan kas manual. */
export async function loadCash(db: SupabaseClient, userId: string): Promise<CashRow[]> {
  const [sales, manual] = await Promise.all([
    all<{ date: string; total_amount: number }>((f) =>
      db.from('income_logs').select('date, total_amount').eq('created_by', userId).order('id').range(f, f + 999)),
    all<CashRow>((f) =>
      db.from('cash_entries').select('id, date, type, category, note, amount, stock_qty').eq('owner_id', userId).order('id').range(f, f + 999)),
  ]);
  return [
    ...sales.map((s) => ({ date: s.date, type: 'masuk' as const, category: 'Penjualan', note: '', amount: Number(s.total_amount) })),
    ...manual.map((m) => ({ ...m, amount: Number(m.amount) })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

/** Ringkasan bulan berjalan (zona waktu WIB). */
export async function summarize(db: SupabaseClient, userId: string) {
  const now = today();
  const start = `${now.slice(0, 7)}-01`;
  const [rows, products, prices, items] = await Promise.all([
    loadCash(db, userId),
    db.from('products').select('id, name, aliases, unit, stock, default_price, avg_cost').eq('owner_id', userId).order('name'),
    db.from('price_entries').select('raw_product_name, price, unit').eq('created_by', userId).order('recorded_at', { ascending: false }),
    all<{ product_id: string | null; qty: number; subtotal: number; unit_cost: number | null }>((f) =>
      db.from('income_items').select('product_id, qty, subtotal, unit_cost, income_logs!inner(created_by, date)')
        .eq('income_logs.created_by', userId).gte('income_logs.date', start).lte('income_logs.date', now).order('id').range(f, f + 999)),
  ]);
  if (products.error || prices.error) throw new Error('Gagal membaca data. Sudah menjalankan accounting.sql?');
  const list = products.data;

  // Modal: rata-rata dari pembelian; kalau belum ada, perkiraan dari harga supplier terbaru.
  const cost = new Map<string, number>();
  for (const p of list) if (p.avg_cost != null) cost.set(p.id, Number(p.avg_cost));
  for (const e of prices.data) {
    const p = list.find((x) => x.id === matchProduct(e.raw_product_name, list, 0.75).product_id);
    if (p && !cost.has(p.id) && p.unit?.toLowerCase() === e.unit?.toLowerCase()) cost.set(p.id, Number(e.price));
  }

  const sum = (l: CashRow[]) => l.reduce((s, r) => s + r.amount, 0);
  const net = (l: CashRow[]) => sum(l.filter((r) => r.type === 'masuk')) - sum(l.filter((r) => r.type === 'keluar'));
  const upToNow = rows.filter((r) => r.date <= now);
  const isOpening = (r: CashRow) => r.category.toLowerCase() === 'saldo awal';
  const month = upToNow.filter((r) => r.date >= start && !isOpening(r));
  const masuk = sum(month.filter((r) => r.type === 'masuk'));
  const keluar = sum(month.filter((r) => r.type === 'keluar'));

  // HPP = modal barang yang TERJUAL, bukan seluruh belanja stok.
  let hpp = 0;
  let tanpaModal = 0;
  let diperkirakan = 0;
  for (const i of items) {
    const unit = i.unit_cost ?? (i.product_id ? cost.get(i.product_id) : undefined);
    if (unit == null) tanpaModal += Number(i.subtotal);
    else {
      hpp += Number(unit) * Number(i.qty);
      if (i.unit_cost == null) diperkirakan += Number(i.subtotal);
    }
  }
  const omzet = sum(month.filter((r) => r.category === 'Penjualan'));
  const biaya = sum(month.filter((r) => r.type === 'keluar' && !['belanja stok', 'ambilan pribadi'].includes(r.category.toLowerCase())));
  const labaKotor = omzet - tanpaModal - hpp;

  const { data: losses, error: lossError } = await db.from('stock_movements')
    .select('product_id, change_amount, unit_cost, note, created_at')
    .eq('user_id', userId).eq('is_loss', true).gte('created_at', `${start}T00:00:00+07:00`)
    .order('created_at', { ascending: false }).limit(200);
  if (lossError) throw new Error('Gagal membaca barang keluar. Sudah menjalankan schema.sql?');
  const barangKeluar = losses.map((l) => {
    const jumlah = -Number(l.change_amount);
    return {
      tanggal: l.created_at as string,
      nama: list.find((p) => p.id === l.product_id)?.name as string,
      jumlah,
      alasan: l.note as string,
      kerugian: jumlah * Number(l.unit_cost ?? cost.get(l.product_id) ?? 0),
    };
  });
  const kerugian = barangKeluar.reduce((s, l) => s + l.kerugian, 0);

  return {
    bulan: now.slice(0, 7),
    saldo_awal_bulan: net(upToNow.filter((r) => r.date < start || isOpening(r))),
    kas_masuk: masuk,
    kas_keluar: keluar,
    arus_kas_bersih: masuk - keluar,
    saldo_tercatat: net(upToNow),
    omzet,
    hpp,
    biaya_operasional: biaya,
    laba_kotor_perkiraan: labaKotor,
    laba_bersih_perkiraan: labaKotor - biaya - kerugian,
    kerugian_barang: kerugian,
    barang_keluar: barangKeluar.slice(0, 10),
    penjualan_tanpa_modal: tanpaModal,
    penjualan_modal_perkiraan: diperkirakan,
    nilai_stok: list.reduce((s, p) => s + Math.max(Number(p.stock), 0) * (cost.get(p.id) ?? 0), 0),
    margin_produk: list.filter((p) => cost.has(p.id) && Number(p.default_price) > 0)
      .map((p) => ({ nama: p.name, margin_persen: Math.round(((Number(p.default_price) - cost.get(p.id)!) / Number(p.default_price)) * 100) }))
      .sort((a, b) => a.margin_persen - b.margin_persen),
    produk_tanpa_modal: list.filter((p) => !cost.has(p.id)).map((p) => p.name),
    stok_menipis: list.filter((p) => Number(p.stock) <= 5).map((p) => `${p.name} (${p.stock} ${p.unit})`),
    produk: list.map((p) => ({ id: p.id as string, nama: p.name as string, satuan: p.unit as string })),
  };
}