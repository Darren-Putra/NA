# KasNiaga Ops

Aplikasi pembukuan toko untuk usaha kecil (Next.js 16, TypeScript, Tailwind CSS 4, Supabase), dilengkapi **Asisten Toko** — agen AI yang membaca data toko, menyusun langkah, dan mengajukan tindakan untuk disetujui pemilik sebelum dijalankan.

## Fitur
- **Dasbor toko** — ringkasan pemasukan, produk stok menipis, harga bahan termurah per produk, dan akses cepat ke menu utama.
- **Stok & Produk Jual** — kelola produk, harga jual, penyesuaian stok, serta riwayat mutasi stok.
- **Buku Penjualan Harian** — pindai foto buku catatan atau catat penjualan manual; stok produk berkurang otomatis.
- **Bahan & Supplier** — catat harga beli dari supplier (tempel teks, unggah foto nota, atau ketik manual), bandingkan harga termurah, dan kelola daftar supplier.
- **Asisten Toko (`/agent`)** — tanya jawab dengan agen AI yang dapat memanggil tool (`baca_database`, `ajukan_pesanan`, `ajukan_perubahan_stok`, dll.). Setiap aksi yang mengubah data selalu muncul sebagai draf persetujuan (**Setujui** / **Tolak**) sebelum ditulis ke database.
- **Admin** — antrean review, master data lintas toko, log AI, dan pengaturan ekstraksi.

## Tampilan
Antarmuka memakai arah editorial ledger: kanvas kertas krem, sidebar hijau tinta gelap, aksen hijau tua & emas, judul serif Fraunces, isi Plus Jakarta Sans, dan label/angka IBM Plex Mono. Token warna dan utilitas ada di `src/app/globals.css`.

## Pemasangan

Butuh Node.js 20.12+, proyek Supabase (cloud), dan API AI berformat OpenAI yang mendukung *tool calling*.

1. `npm install`
2. Salin `.env.example` menjadi `.env.local`, lalu isi:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_ANON_KEY=
   SUPABASE_SERVICE_ROLE_KEY=
   AI_API_URL=https://penyedia-ai/v1/chat/completions
   AI_API_KEY=
   AI_MODEL=
   ```
3. Di Supabase SQL Editor, jalankan `supabase/schema.sql`, lalu `supabase/agent.sql`.
4. Pastikan bucket privat `uploads` ada di Supabase Storage.
5. Isi data demo: `npm run seed:agent` (atau `node scripts/seed-agent.mjs`).
6. `npm run dev`, lalu buka http://localhost:3000

**Akun demo:** `demo.agen@kasniaga.id` / `DemoKasNiaga2026!`

Perintah lain: `npm run build` (build produksi), `npm run lint` (ESLint), `npx tsc --noEmit` (typecheck).

## Memakai Asisten Toko
Buka `/agent`, lalu tulis misalnya:
- "Siapkan belanja dari supplier termurah"
- "Ubah stok Telur Ayam jadi 20"

Agen menampilkan langkah yang dijalankan (tool apa, berhasil atau tidak), lalu kartu draf berisi kondisi sebelum → sesudah. Periksa draf tersebut, lalu tekan **Setujui & Jalankan** atau **Tolak**.

## Yang Harus Diperhatikan
- Jangan *commit* `.env.local`. `SUPABASE_SERVICE_ROLE_KEY` hanya untuk server.
- Jalankan ulang `agent.sql` setiap kali berkasnya berubah.
- Periksa nama, satuan, dan jumlah di draf sebelum menyetujui.
- Pesanan tidak terkirim otomatis. Pemilik mengirimnya sendiri lewat WhatsApp.
- Data toko dikirim ke penyedia AI, jadi pakai data fiktif saat menguji.
- Seeder mengatur ulang data akun demo setiap dijalankan.

## Jika Bermasalah
| Gejala | Cek |
|---|---|
| Asisten tidak bisa dihubungi | isi `AI_API_URL`, `AI_API_KEY`, `AI_MODEL`, lalu lihat log terminal |
| Riwayat gagal dimuat | `agent.sql` sudah dijalankan? |
| Agen tidak membuat draf | model mendukung *tool calling*? |
| Halaman error saat build/pre-render | pastikan `next.config.ts` tidak mengaktifkan `cacheComponents` |

Setelah mengubah `.env.local`, mulai ulang server.

## Struktur Singkat
- `src/app/(app)/` — halaman setelah login: dasbor, `agent`, `master`, `income/scan`, `pricelist/upload`, `admin/*`.
- `src/components/ui/` — komponen dasar (Button, Card, Badge, StatCard, Modal, Toast, EmptyState, AiProgressPanel).
- `src/components/layout/AppShell.tsx` — sidebar gelap, header mobile, drawer.
- `src/lib/agent/` — loop agen (`run.ts`) dan definisi tool (`tools.ts`).
- `supabase/` — `schema.sql` dan `agent.sql`.
- `scripts/` — seeder data demo.

## Penggunaan AI
Sebagian kode agen dan penyesuaian antarmuka dibuat dengan bantuan asisten AI (Claude/Anthropic dan OpenCode).
