# KasNiaga Ops

Aplikasi pembukuan toko untuk usaha kecil (Next.js 16, TypeScript, Tailwind CSS 4, Supabase), dilengkapi **Asisten Toko** — agen AI yang membaca data toko, menyusun langkah, dan mengajukan tindakan untuk disetujui pemilik sebelum dijalankan.

## Fitur

- **Dasbor Toko (`/`)** — ringkasan arus kas, perkiraan laba kotor/bersih, margin terendah, stok menipis, dan nilai stok. Dilengkapi panel kas untuk mencatat kas masuk/keluar manual, mencatat **beli stok (tunai)**, serta unduh/unggah rekap Excel (`.xlsx`).
- **Asisten Toko (`/agent`)** — ruang chat agen AI dengan riwayat percakapan. Agen memanggil tool untuk membaca data, menganalisis, lalu mengajukan draf perubahan yang harus disetujui (**Setujui & Jalankan** / **Tolak**) sebelum ditulis ke database.
- **Data Toko (`/toko`)** — daftar produk, harga termurah per produk, dan riwayat aktivitas toko.
- **Stok & Produk Jual (`/master`)** — kelola produk, harga jual, penyesuaian stok, serta riwayat mutasi stok.
- **Buku Penjualan (`/income/scan`)** — pindai foto buku catatan atau catat penjualan manual; stok produk berkurang otomatis dan modal terjual dikunci.
- **Bahan & Supplier (`/pricelist/upload`)** — catat harga beli dari supplier (tempel teks, unggah foto nota, atau ketik manual), bandingkan harga termurah, dan kelola daftar supplier.
- **Admin (`/admin/*`)** — antrean review, master data lintas toko, log AI, dan pengaturan ekstraksi.

### Tool Asisten Toko

| Tool | Fungsi |
|---|---|
| `baca_database` | Baca ulang data toko terbaru |
| `analisis_keuangan` | Arus kas, saldo, perkiraan laba, dan margin produk bulan ini |
| `analisis_penjualan` | Omzet, tren, produk paling laris/lambat, omzet per hari (1–90 hari) |
| `rencana_belanja` | Prediksi kebutuhan beli + pilihan supplier termurah, bisa dibatasi anggaran |
| `cek_harga_pasar` | Cari dan rangkum harga pasar dari berita terkini (RSS Google News) |
| `ajukan_pembelian_stok` | Catat pembelian tunai: stok naik, kas keluar, modal rata-rata terisi |
| `ajukan_pesanan` | Susun draf pesanan ke satu supplier |
| `ajukan_ubah_produk` / `ajukan_tambah_produk` | Usulkan perubahan atau produk baru |
| `ajukan_ubah_harga_supplier` / `ajukan_tambah_harga_supplier` / `ajukan_hapus_harga_supplier` | Usulkan perubahan/hapus harga beli |
| `ajukan_ubah_supplier` | Usulkan perubahan data supplier |

## Tampilan

Antarmuka memakai arah editorial ledger: kanvas kertas krem, sidebar hijau tinta gelap, aksen hijau tua & emas, judul serif Fraunces, isi Plus Jakarta Sans, dan label/angka IBM Plex Mono. Token warna dan utilitas ada di `src/app/globals.css`. Halaman Asisten Toko memakai tata letak chat penuh (gelembung pengguna di kanan, balasan asisten di kiri) yang responsif di desktop maupun ponsel.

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

### Deploy

Workflow `.github/workflows/deploy.yml` menjalankan deploy otomatis setiap ada push ke `main` di runner self-hosted (Raspberry Pi): `git pull` → `npm install` → `npm run build` → restart `na-web.service`.

## Memakai Asisten Toko

Buka `/agent`, lalu tulis misalnya:
- "Barang apa yang hampir habis?"
- "Siapkan belanja dari supplier termurah"
- "Ringkas penjualan 30 hari terakhir"
- "Rencana belanja dengan anggaran 1 juta"
- "Cek harga pasar telur ayam"
- "Saya sudah beli 2 kg telur dari Supplier A 30 ribu per kg"
- "Ubah stok Telur Ayam jadi 20"

Agen menampilkan langkah yang dijalankan (tool apa, berhasil atau tidak), lalu kartu draf berisi kondisi sebelum → sesudah. Periksa draf tersebut, lalu tekan **Setujui & Jalankan** atau **Tolak**. Tidak ada data yang berubah sebelum disetujui.

## Yang Harus Diperhatikan

- Jangan *commit* `.env.local`. `SUPABASE_SERVICE_ROLE_KEY` hanya untuk server.
- Jalankan ulang `schema.sql` dan `agent.sql` setiap kali berkasnya berubah.
- Periksa nama, satuan, dan jumlah di draf sebelum menyetujui.
- Pesanan tidak terkirim otomatis. Pemilik mengirimnya sendiri lewat WhatsApp.
- Data toko dikirim ke penyedia AI, jadi pakai data fiktif saat menguji.
- Seeder mengatur ulang data akun demo setiap dijalankan.

## Jika Bermasalah

| Gejala | Cek |
|---|---|
| Error "Gagal membaca data kas" | jalankan `schema.sql` terbaru (bagian 7–9) di Supabase SQL Editor |
| Asisten tidak bisa dihubungi | isi `AI_API_URL`, `AI_API_KEY`, `AI_MODEL`, lalu lihat log terminal |
| Riwayat gagal dimuat | `agent.sql` sudah dijalankan? |
| Agen tidak membuat draf | model mendukung *tool calling*? |
| Halaman error saat build/pre-render | pastikan `next.config.ts` tidak mengaktifkan `cacheComponents` |

Setelah mengubah `.env.local`, mulai ulang server.

## Struktur Singkat

- `src/app/(app)/` — halaman setelah login: dasbor (`/`), `agent`, `toko`, `master`, `income/scan`, `pricelist/upload`, `admin/*`.
- `src/app/api/` — endpoint API: agen (`agent/chat`, `agent/actions/[id]`), kas (`cash`), produk, stok, supplier, penjualan, admin.
- `src/components/ui/` — komponen dasar (Button, Card, Badge, StatCard, Modal, Toast, EmptyState, AiProgressPanel).
- `src/components/layout/AppShell.tsx` — sidebar gelap, header mobile, drawer.
- `src/lib/agent/` — loop agen (`run.ts`), definisi tool (`tools.ts`), analisis & prediksi (`analysis.ts`).
- `src/lib/cashflow.ts` — perhitungan arus kas, HPP, laba, dan margin.
- `supabase/` — `schema.sql` dan `agent.sql`.
- `scripts/` — seeder data demo.

## Pengembang

**Kevin Qiendra Syahputra**
Email: kevinqius5@gmail.com

## Penggunaan AI

Sebagian kode agen dan penyesuaian antarmuka dibuat dengan bantuan asisten AI (Claude/Anthropic dan OpenCode).
