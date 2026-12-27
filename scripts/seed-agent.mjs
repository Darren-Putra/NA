// Data percobaan Asisten Restock. Semua data fiktif.
// Jalankan: node scripts/seed-agent.mjs
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';

if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local');
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
if (!url || !key) {
  throw new Error('Isi NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di .env.local');
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const EMAIL = 'demo.agen@kasniaga.id'; // hanya data akun ini yang dihapus dan dibuat ulang
const password = 'DemoKasNiaga2026!'; // akun demo publik, jangan dipakai untuk data asli

const must = async (query) => {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
};
const day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

async function getUserId() {
  const { users } = await must(db.auth.admin.listUsers({ page: 1, perPage: 1000 }));
  const found = users.find((u) => u.email === EMAIL);
  if (found) {
    await must(db.auth.admin.updateUserById(found.id, { password }));
    return found.id;
  }
  const { user } = await must(
    db.auth.admin.createUser({
      email: EMAIL,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Pemilik Demo', shop_name: 'Warung Demo Sejahtera' },
    })
  );
  return user.id;
}

const uid = await getUserId();
await must(db.from('profiles').update({ full_name: 'Pemilik Demo', shop_name: 'Warung Demo Sejahtera' }).eq('id', uid));

// Bersihkan data lama akun demo
await must(db.from('agent_sessions').delete().eq('owner_id', uid));
await must(db.from('income_logs').delete().eq('created_by', uid));
await must(db.from('stores').delete().eq('owner_id', uid));
await must(db.from('products').delete().eq('owner_id', uid));

// [nama, satuan, stok, harga jual, terjual rata-rata per hari]
const PRODUCTS = [
  ['Beras Premium 5kg', 'sak', 3, 78000, 2],
  ['Beras Medium 5kg', 'sak', 25, 68000, 1],
  ['Minyak Goreng 1L', 'pcs', 4, 19000, 4],
  ['Minyak Goreng 2L', 'pcs', 18, 37000, 1],
  ['Gula Pasir 1kg', 'pcs', 3, 17500, 3],
  ['Garam Dapur 250g', 'pcs', 50, 4000, 2],
  ['Tepung Terigu 1kg', 'pcs', 6, 13000, 2],
  ['Telur Ayam', 'kg', 1, 30000, 3],
  ['Mie Instan Goreng', 'dus', 0, 115000, 1],
  ['Mie Instan Kuah', 'dus', 9, 110000, 1],
  ['Kopi Sachet', 'bks', 5, 15000, 1],
  ['Teh Celup', 'dus', 40, 8000, 1],
  ['Susu Kental Manis', 'pcs', 7, 13500, 2],
  ['Kecap Manis 520ml', 'pcs', 14, 24000, 1],
  ['Saus Sambal 340ml', 'pcs', 2, 16000, 1],
  ['Sabun Mandi', 'pcs', 30, 4500, 2],
  ['Sabun Cuci Piring', 'pcs', 2, 6000, 1], // sengaja tanpa supplier
  ['Deterjen 800g', 'pcs', 5, 22000, 1],
  ['Air Mineral 600ml', 'dus', 4, 52000, 2],
  ['Gas Elpiji 3kg', 'tabung', 3, 23000, 4],
];

// [nama, kontak, lokasi] - nomor sengaja tidak valid
const SUPPLIERS = [
  ['Grosir Contoh Makmur', '080000000001', 'Pasar Fiktif'],
  ['Agen Sembako Uji', '080000000002', 'Jalan Contoh'],
  ['Distributor Simulasi Jaya', '080000000003', 'Ruko Rekaan'],
  ['Toko Grosir Latihan', '080000000004', 'Blok Dummy'],
];

const products = await must(
  db.from('products')
    .insert(PRODUCTS.map(([name, unit, stock, default_price]) => ({ owner_id: uid, name, unit, stock, default_price })))
    .select('id, name')
);
const stores = await must(
  db.from('stores')
    .insert(SUPPLIERS.map(([name, contact, location]) => ({ owner_id: uid, name, contact, location })))
    .select('id, name')
);
const storeId = (i) => stores.find((s) => s.name === SUPPLIERS[i][0]).id;

// Tiap barang punya 3 penawaran dengan harga berbeda
const prices = PRODUCTS.filter(([name]) => name !== 'Sabun Cuci Piring').flatMap(([name, unit, , sell], i) =>
  [0, 1, 2].map((n) => ({
    store_id: storeId((i + n) % SUPPLIERS.length),
    raw_product_name: name,
    unit: name === 'Kopi Sachet' ? 'pcs' : unit, // sengaja beda satuan
    price: Math.round((sell * (0.82 + ((i + n * 2) % 5) * 0.025)) / 100) * 100,
    created_by: uid,
  }))
);
await must(db.from('price_entries').insert(prices));

// Penjualan 60 hari dengan sedikit variasi
for (let ago = 59; ago >= 0; ago--) {
  const items = PRODUCTS.map(([name, , , price, perDay], i) => {
    const qty = Math.max(0, perDay + ((ago + i) % 3) - 1);
    return { product_id: products.find((p) => p.name === name).id, raw_item_name: name, qty, unit_price: price, subtotal: qty * price };
  }).filter((item) => item.qty > 0);
  const [log] = await must(
    db.from('income_logs')
      .insert({ date: day(ago), created_by: uid, total_amount: items.reduce((s, i) => s + i.subtotal, 0) })
      .select('id')
  );
  await must(db.from('income_items').insert(items.map((i) => ({ ...i, income_log_id: log.id }))));
}

console.log(`Selesai. Email: ${EMAIL}  Password: ${password}`);