# KasNiaga Ops

Aplikasi pembukuan operasional toko berbasis Next.js 16 (App Router, TypeScript, Tailwind CSS v4). Setiap pengguna adalah pemilik toko mandiri yang mengelola stok dan harga jual produknya sendiri, mencatat buku penjualan harian, serta membandingkan harga beli bahan baku antar supplier tanpa memerlukan persetujuan administrator.

## Fitur Utama

- **Dasbor Toko (`/`)**: Ringkasan penjualan hari ini dan bulan ini, pemantauan produk dengan stok menipis atau habis, perbandingan harga bahan baku termurah, pengaturan identitas toko, serta riwayat catatan toko.
- **Stok & Produk Jual (`/master`)**: Kelola daftar produk yang dijual toko beserta jumlah stok, satuan jual, harga jual, dan alias tulisan buku penjualan. Dilengkapi tombol penyesuaian stok cepat (`-1`, `+1`, dan `Isi Stok`).
- **Buku Penjualan Harian (`/income/scan`)**: Pindai foto buku tulis penjualan harian atau catat manual. Sistem mencocokkan barang terjual ke produk jual toko, mengisi harga jual otomatis, memotong stok produk saat disimpan, serta mengembalikan stok otomatis apabila catatan penjualan dihapus.
- **Bahan & Supplier (`/pricelist/upload`)**: Terpisah penuh dari produk jualan. Tempel teks daftar harga, unggah foto nota belanja, atau ketik manual harga beli bahan mentah dari berbagai supplier, lalu langsung lihat perbandingan supplier termurah di halaman yang sama.
- **Administrasi Sistem (`/admin/ai-logs`, `/admin/master`)**: Khusus administrator untuk memantau log aktivitas pembacaan beserta pengaturannya, serta melihat akun pemilik toko dan mengoreksi data apabila diperlukan.

## Setup

1. **Salin dan isi variabel lingkungan**
   Salin `.env.example` menjadi `.env.local`, lalu isi nilai berikut:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   SUPABASE_SERVICE_ROLE_KEY=eyJ...
   AI_API_KEY=AIza...
   AI_MODEL=gemini-3.5-flash-lite
   ```

2. **Jalankan skema database**
   Buka **SQL Editor** pada dashboard database Anda, tempel seluruh isi file [`supabase/schema.sql`](supabase/schema.sql), lalu klik **Run**. Skrip bersifat idempoten sehingga aman dijalankan untuk instalasi baru maupun pembaruan dari versi sebelumnya.

3. **Pastikan bucket penyimpanan `uploads` tersedia**
   Pastikan bucket private bernama `uploads` aktif pada menu Storage agar foto buku penjualan harian tersimpan permanen.

4. **Menjadikan akun sebagai Administrator (opsional)**
   Jika ingin mengakses menu pemantauan log dan pengelolaan akun lintas toko, jalankan perintah SQL berikut:
   ```sql
   update public.profiles
   set role = 'admin'
   where id = (select id from auth.users where email = 'email-anda@domain.com');
   ```

5. **Jalankan server pengembangan**
   ```bash
   npm run dev
   ```
   Buka [http://localhost:3000](http://localhost:3000).
   
## Asisten Restock (agen AI)

1. Jalankan `supabase/schema.sql`, lalu `supabase/agent.sql`.
2. Buka menu **Asisten Restock** dan tulis, misalnya, "Cek barang yang mau habis dan siapkan belanjanya".
3. Agen membaca stok, penjualan, dan harga supplier, lalu membuat draf. Pesanan dan perubahan harga hanya dijalankan setelah pemilik menekan **Setujui**.

Catatan: agen memakai API Gemini langsung (`AI_API_KEY`, `AI_MODEL`). Pengiriman pesan dilakukan pemilik lewat tautan WhatsApp.