import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { matchProduct } from '@/lib/matcher';
import { ANALYSIS_DECLARATIONS, runAnalysisTool } from './analysis';

export interface ToolContext {
  supabase: SupabaseClient;
  userId: string; // selalu dari sesi login, tidak pernah dari model
  sessionId: string;
}

/** Potret database toko milik pengguna, dibaca ulang setiap ada perintah. */
export async function loadSnapshot({ supabase, userId, sessionId }: ToolContext) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [products, stores, prices, sales, actions] = await Promise.all([
    supabase.from('products').select('id, name, aliases, unit, stock, default_price, avg_cost').eq('owner_id', userId).order('name').limit(200),
    supabase.from('stores').select('id, name, contact, location').eq('owner_id', userId).limit(50),
    supabase.from('price_entries').select('id, store_id, raw_product_name, price, unit').eq('created_by', userId)
      .order('recorded_at', { ascending: false }).limit(200),
    supabase.from('income_items').select('product_id, qty, income_logs!inner(created_by, date)')
      .eq('income_logs.created_by', userId).gte('income_logs.date', since).limit(1000),
    supabase.from('agent_actions').select('type, status, payload').eq('session_id', sessionId)
      .order('created_at', { ascending: false }).limit(10),
  ]);
  if (products.error || stores.error || prices.error || sales.error || actions.error) {
    throw new Error('Gagal membaca database.');
  }
  const sold = new Map<string, number>();
  for (const row of sales.data) {
    if (row.product_id) sold.set(row.product_id, (sold.get(row.product_id) ?? 0) + Number(row.qty));
  }
  const { data: bought } = await supabase.from('cash_entries').select('date, note, amount')
    .eq('owner_id', userId).not('stock_qty', 'is', null).order('date', { ascending: false }).limit(20);
  return {
    pembelian_terakhir: bought ?? [],
    produk: products.data.map((p) => ({
      id: p.id, nama: p.name, satuan: p.unit, stok: Number(p.stock),
      harga_jual: p.default_price, modal_rata_rata: p.avg_cost, terjual_30_hari: sold.get(p.id) ?? 0,
    })),
    supplier: stores.data.map((s) => ({ id: s.id, nama: s.name, kontak: s.contact, lokasi: s.location })),
    harga_beli: prices.data.map((e) => ({
      id: e.id, supplier_id: e.store_id, nama_bahan: e.raw_product_name, harga: e.price, satuan: e.unit,
      cocok_dengan_produk: matchProduct(e.raw_product_name, products.data, 0.75).product_name,
    })),
    draf_sesi_ini: actions.data.map((a) => ({ jenis: a.type, judul: (a.payload as { title?: string }).title, status: a.status })),
  };
}

const str = { type: 'string' };
const num = { type: 'number' };
const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []) => ({
  name,
  description,
  parameters: { type: 'object', properties, required },
});

export const TOOL_DECLARATIONS = [
  ...ANALYSIS_DECLARATIONS,
  tool('baca_database', 'Baca ulang data toko terbaru.', {}),
  tool('ajukan_pembelian_stok', 'Catat barang yang SUDAH dibeli tunai: stok bertambah dan kas keluar setelah disetujui.', {
    product_id: str, supplier: str, qty: num, satuan_beli: str,
    isi_per_satuan: { type: 'number', description: 'Berapa satuan stok produk dalam 1 satuan beli' }, harga_per_satuan: num,
  }, ['product_id', 'supplier', 'qty', 'satuan_beli', 'isi_per_satuan', 'harga_per_satuan']),
  tool('ajukan_pesanan', 'Draf pesanan ke SATU supplier.', {
    items: { type: 'array', items: { type: 'object', properties: { price_entry_id: str, qty: num }, required: ['price_entry_id', 'qty'] } },
  }, ['items']),
  tool('ajukan_ubah_produk', 'Usulkan perubahan nama, satuan, stok, atau harga jual produk. Isi hanya yang berubah.',
    { product_id: str, name: str, unit: str, stock: num, default_price: num, alasan: str,
      koreksi_hitung: { type: 'boolean', description: 'true hanya jika angka stok dulu salah input' } }, ['product_id', 'alasan']),
  tool('ajukan_penjualan', 'Barang TERJUAL: stok berkurang dan pemasukan tercatat sesuai harga jual.', { product_id: str, qty: num }, ['product_id', 'qty']),
  tool('ajukan_stok_keluar', 'Barang keluar TANPA uang (rusak, hilang, kedaluwarsa, dipakai sendiri).', { product_id: str, qty: num, alasan: str }, ['product_id', 'qty', 'alasan']),
  tool('ajukan_tambah_produk', 'Usulkan produk baru.',
    { name: str, unit: str, stock: num, default_price: num }, ['name', 'unit', 'stock', 'default_price']),
  tool('ajukan_ubah_harga_supplier', 'Usulkan perubahan nama bahan, harga beli, atau satuan pada catatan supplier.',
    { price_entry_id: str, raw_product_name: str, price: num, unit: str, alasan: str }, ['price_entry_id', 'alasan']),
  tool('ajukan_tambah_harga_supplier', 'Usulkan catatan harga beli baru.',
    { store_id: str, raw_product_name: str, price: num, unit: str }, ['store_id', 'raw_product_name', 'price', 'unit']),
  tool('ajukan_hapus_harga_supplier', 'Usulkan penghapusan satu catatan harga beli.',
    { price_entry_id: str, alasan: str }, ['price_entry_id', 'alasan']),
  tool('ajukan_ubah_supplier', 'Usulkan perubahan nama, kontak, atau lokasi supplier.',
    { store_id: str, name: str, contact: str, location: str, alasan: str }, ['store_id', 'alasan']),
];

const id = z.string().uuid();
const text = z.string().trim().min(1).max(120);
const amount = z.coerce.number().min(0).max(1_000_000_000);

const LABEL: Record<string, string> = {
  name: 'Nama', unit: 'Satuan', stock: 'Stok', default_price: 'Harga jual',
  raw_product_name: 'Nama bahan', price: 'Harga beli', contact: 'Kontak', location: 'Lokasi',
};
export const OWNER_COLUMN = { products: 'owner_id', stores: 'owner_id', price_entries: 'created_by' } as const;
export type Table = keyof typeof OWNER_COLUMN;

async function findRow(ctx: ToolContext, table: Table, rowId: string) {
  const { data } = await ctx.supabase.from(table).select('*')
    .eq('id', rowId).eq(OWNER_COLUMN[table], ctx.userId).maybeSingle();
  if (!data) throw new Error('Data tidak ditemukan.');
  return data as Record<string, unknown>;
}

async function createAction(ctx: ToolContext, type: string, payload: Record<string, unknown>) {
  const { error } = await ctx.supabase.from('agent_actions')
    .insert({ session_id: ctx.sessionId, owner_id: ctx.userId, type, payload });
  if (error) throw new Error('Gagal menyimpan draf.');
  return { status: 'menunggu persetujuan pemilik', judul: payload.title };
}

async function proposeUpdate(ctx: ToolContext, table: Table, rowId: string, values: Record<string, unknown>, reason: string) {
  const row = await findRow(ctx, table, rowId);
  const changes = Object.entries(values)
    .filter(([key, value]) => value !== undefined && String(value) !== String(row[key] ?? ''))
    .map(([field, after]) => ({ field, label: LABEL[field], before: row[field] ?? null, after }));
  if (changes.length === 0) throw new Error('Tidak ada yang berubah.');
  return createAction(ctx, 'ubah_data', {
    title: `Ubah ${row.name ?? row.raw_product_name}`, table, target_id: rowId, changes, reason,
  });
}

function proposeInsert(ctx: ToolContext, table: Table, title: string, values: Record<string, unknown>) {
  const changes = Object.entries(values)
    .filter(([key]) => LABEL[key])
    .map(([field, after]) => ({ field, label: LABEL[field], before: null, after }));
  return createAction(ctx, 'tambah_data', { title, table, values, changes });
}

export async function runTool(ctx: ToolContext, name: string, args: unknown): Promise<unknown> {
  switch (name) {
    case 'baca_database':
      return loadSnapshot(ctx);

    case 'ajukan_ubah_produk': {
      const { product_id, alasan, koreksi_hitung, ...values } = z.object({
        product_id: id, alasan: text, koreksi_hitung: z.boolean().optional(), name: text.optional(), unit: text.optional(),
        stock: amount.optional(), default_price: amount.optional(),
      }).parse(args);
      const before = await findRow(ctx, 'products', product_id);
      if (values.stock !== undefined && values.stock < Number(before.stock) && !koreksi_hitung) {
        throw new Error('Untuk mengurangi stok gunakan ajukan_penjualan atau ajukan_stok_keluar.');
      }
      return proposeUpdate(ctx, 'products', product_id, values, alasan);
    }

    case 'ajukan_tambah_produk': {
      const values = z.object({ name: text, unit: text, stock: amount, default_price: amount }).parse(args);
      return proposeInsert(ctx, 'products', `Tambah produk ${values.name}`, values);
    }

    case 'ajukan_ubah_harga_supplier': {
      const { price_entry_id, alasan, ...values } = z.object({
        price_entry_id: id, alasan: text, raw_product_name: text.optional(), price: amount.optional(), unit: text.optional(),
      }).parse(args);
      return proposeUpdate(ctx, 'price_entries', price_entry_id, values, alasan);
    }

    case 'ajukan_tambah_harga_supplier': {
      const values = z.object({ store_id: id, raw_product_name: text, price: amount, unit: text }).parse(args);
      const store = await findRow(ctx, 'stores', values.store_id);
      return proposeInsert(ctx, 'price_entries', `Tambah harga dari ${store.name}`, values);
    }

    case 'ajukan_hapus_harga_supplier': {
      const input = z.object({ price_entry_id: id, alasan: text }).parse(args);
      const row = await findRow(ctx, 'price_entries', input.price_entry_id);
      return createAction(ctx, 'hapus_harga', {
        title: `Hapus harga ${row.raw_product_name} (${row.price})`, target_id: input.price_entry_id, reason: input.alasan,
      });
    }

    case 'ajukan_ubah_supplier': {
      const { store_id, alasan, ...values } = z.object({
        store_id: id, alasan: text, name: text.optional(), contact: text.optional(), location: text.optional(),
      }).parse(args);
      return proposeUpdate(ctx, 'stores', store_id, values, alasan);
    }

    case 'ajukan_pembelian_stok': {
      const d = z.object({
        product_id: id, supplier: text, qty: z.coerce.number().positive(), satuan_beli: text,
        isi_per_satuan: z.coerce.number().positive(), harga_per_satuan: z.coerce.number().positive(),
      }).parse(args);
      const product = await findRow(ctx, 'products', d.product_id);
      const added = d.qty * d.isi_per_satuan;
      const unitCost = d.harga_per_satuan / d.isi_per_satuan;
      const lama = product.avg_cost == null ? null : Number(product.avg_cost);
      return createAction(ctx, 'beli_stok', {
        title: `Beli ${d.qty} ${d.satuan_beli} ${product.name} dari ${d.supplier}`,
        purchase: d,
        reason: `1 ${d.satuan_beli} = ${d.isi_per_satuan} ${product.unit}, ${d.harga_per_satuan} per ${d.satuan_beli}. Pastikan sudah benar.`,
        changes: [
          { field: 'stock', label: `Stok (${product.unit})`, before: Number(product.stock), after: Number(product.stock) + added },
          { field: 'default_price', label: `Modal per ${product.unit} (pembelian ini)`, before: lama, after: Math.round(unitCost) },
          { field: 'price', label: 'Kas keluar', before: null, after: d.qty * d.harga_per_satuan },
        ],
      });
    }

    case 'ajukan_penjualan':
    case 'ajukan_stok_keluar': {
      const sale = name === 'ajukan_penjualan';
      const d = z.object({ product_id: id, qty: z.coerce.number().positive(), alasan: text.optional() }).parse(args);
      if (!sale && !d.alasan) throw new Error('Alasan wajib diisi.');
      const p = await findRow(ctx, 'products', d.product_id);
      const stock = Number(p.stock);
      const price = Number(p.default_price ?? 0);
      if (stock < d.qty) throw new Error(`Stok tidak cukup, tersisa ${stock}.`);
      if (sale && price <= 0) throw new Error('Harga jual produk belum diisi.');
      const changes: { field: string; label: string; before: unknown; after: unknown }[] = [
        { field: 'stock', label: `Stok (${p.unit})`, before: stock, after: stock - d.qty },
      ];
      if (sale) changes.push({ field: 'price', label: 'Pemasukan', before: null, after: d.qty * price });
      return createAction(ctx, sale ? 'jual_stok' : 'stok_keluar', {
        title: `${sale ? 'Penjualan' : 'Barang keluar'} ${d.qty} ${p.unit} ${p.name}`,
        out: { product_id: d.product_id, qty: d.qty, reason: sale ? null : d.alasan },
        reason: sale ? `Harga jual ${price} per ${p.unit}.` : `${d.alasan}. Tanpa pemasukan; modalnya dihitung sebagai kerugian.`,
        changes,
      });
    }

    case 'ajukan_pesanan': {
      const { items } = z.object({
        items: z.array(z.object({ price_entry_id: id, qty: z.coerce.number().positive().max(10000) })).min(1).max(30),
      }).parse(args);
      const rows = await Promise.all(items.map(async (i) => ({
        ...(await findRow(ctx, 'price_entries', i.price_entry_id)), qty: i.qty,
      }) as Record<string, unknown> & { qty: number }));
      if (new Set(rows.map((r) => r.store_id)).size > 1) throw new Error('Satu pesanan hanya untuk satu supplier.');
      const store = await findRow(ctx, 'stores', rows[0].store_id as string);
      // Isi pesan dan total disusun server dari database, bukan karangan model.
      const lines = rows.map((r) => `- ${r.raw_product_name}: ${r.qty} ${r.unit ?? ''}`.trim());
      return createAction(ctx, 'kirim_pesanan', {
        title: `Pesanan ke ${store.name}`,
        contact: store.contact,
        message: `Halo ${store.name}, saya ingin memesan:\n${lines.join('\n')}\nMohon konfirmasi ketersediaan dan harganya. Terima kasih.`,
        total: rows.reduce((sum, r) => sum + Number(r.price) * r.qty, 0),
      });
    }

    default:
      if (ANALYSIS_DECLARATIONS.some((d) => d.name === name)) return runAnalysisTool(ctx, name, args);
      throw new Error(`Tool tidak dikenal: ${name}`);
  }
}