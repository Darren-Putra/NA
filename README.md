# KasNiaga Ops

Aplikasi pembukuan toko untuk usaha kecil (Next.js 16, TypeScript, Tailwind CSS 4, Supabase), dilengkapi **Asisten Toko**, agen AI yang membaca data toko dan mengajukan tindakan untuk disetujui pemilik.

## Fitur
- Dasbor penjualan dan stok menipis
- Kelola produk, stok, dan harga jual
- Catat penjualan dari foto buku atau manual
- Bandingkan harga beli antar supplier
- Asisten Toko: susun pesanan dan usulkan perubahan data

## Pemasangan

Butuh Node.js 20.12+, proyek Supabase, dan API AI berformat OpenAI yang mendukung *tool calling*.

1. `npm install`
2. Buat `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_ANON_KEY=
   SUPABASE_SERVICE_ROLE_KEY=
   AI_API_URL=https://penyedia-ai/v1/chat/completions
   AI_API_KEY=
   AI_MODEL=
   ```
3. Di Supabase SQL Editor, jalankan `supabase/schema.sql`, lalu `supabase/agent.sql`.
4. Pastikan bucket privat `uploads` ada di Storage.
5. Isi data demo: `node scripts/seed-agent.mjs`
6. `npm run dev`, lalu buka http://localhost:3000

**Akun demo:** `demo.agen@kasniaga.id` / `DemoKasNiaga2026!`

## Memakai Asisten Toko
Buka `/agent`, lalu tulis misalnya:
- "Siapkan belanja dari supplier termurah"
- "Ubah stok Telur Ayam jadi 20"

Periksa kartu draf, lalu tekan **Setujui** atau **Tolak**.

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
| Asisten tidak bisa dihubungi | isi `AI_*`, lalu lihat log terminal |
| Riwayat gagal dimuat | `agent.sql` sudah dijalankan? |
| Agen tidak membuat draf | model mendukung *tool calling*? |

Setelah mengubah `.env.local`, mulai ulang server.

## Penggunaan AI
Sebagian kode agen dibuat dengan bantuan Claude (Anthropic).
