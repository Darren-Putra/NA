# PRD: Stabilisasi QA, Penyempurnaan UX, & Peningkatan Fitur Operasional KasNiaga Ops

## 1. Introduction / Overview

Berdasarkan hasil pengujian QA end-to-end pada aplikasi **KasNiaga Ops**, ditemukan beberapa kendala kritikal yang menghambat alur inti pengguna (seperti error HTTP 500 pada 4 endpoint utama akibat skema database belum sinkron, error HTTP 502 pada ekstraksi AI daftar harga, dan `Nama Toko / Usaha` yang tidak tersimpan saat registrasi), sejumlah masalah UX/konsistensi bahasa, serta peluang penyederhanaan antarmuka dan penambahan fitur operasional yang dibutuhkan pemilik toko.

Dokumen ini mendefinisikan rencana lengkap (**paket stabilisasi + penyempurnaan UX/UI + fitur baru**) untuk memastikan seluruh alur operasional toko—mulai dari registrasi, manajemen produk & stok, pencatatan penjualan yang konsisten secara akuntansi, ekstraksi harga bahan baku berbasis AI, hingga pelaporan dan pelacakan mutasi stok—berjalan andal, konsisten, dan ramah bagi pemilik toko.

---

## 2. Goals

- Menghilangkan seluruh error HTTP 500 pada endpoint operasional utama (`PATCH /api/profile`, `POST /api/products`, `POST /api/stores`, `POST /api/pricelist/commit`) dan memastikan migrasi skema database tersinkronisasi dengan aman.
- Memperbaiki keandalan fitur ekstraksi AI daftar harga (`POST /api/agent/extract-pricelist`) agar tidak lagi gagal dengan HTTP 502 pada input teks standar.
- Memastikan data `Nama Toko / Usaha` tersimpan akurat sejak registrasi dan konsisten di seluruh halaman.
- Menjaga integritas akuntansi penjualan dengan perhitungan total otomatis dari subtotal item ditambah field eksplisit `Diskon / Biaya Tambahan`, serta dukungan edit rincian item beserta koreksi stok otomatis.
- Meningkatkan pengalaman pengguna (UX), aksesibilitas, dan konsistensi bahasa Indonesia penuh (termasuk halaman 404 kustom, validasi form, perapihan header Dasbor, dan penyembunyian pesan teknis skema DB dari pengguna non-admin).
- Menyediakan fitur operasional lanjutan: filter rentang tanggal, pagination, ekspor laporan (CSV/Excel), riwayat mutasi stok (*Stock Movement Log*), tombol *"Catat Penjualan Lagi"*, dan contoh template teks daftar harga.

---

## 3. User Stories

### US-001: Sinkronisasi Skema Database & Perbaikan Endpoint HTTP 500
**Description:** As a developer and store owner, I want the latest database schema migrations to be applied and verified so that profile updates, product creation, supplier creation, and pricelist commits succeed without HTTP 500 errors.

**Acceptance Criteria:**
- [ ] Seluruh migrasi skema database terbaru (termasuk kolom `shop_name` pada profil, kepemilikan produk/toko, dan tabel terkait) terdokumentasi di folder migrasi dan berhasil dijalankan pada environment database aktif.
- [ ] `PATCH /api/profile` mengembalikan HTTP 200 dan menyimpan perubahan `Nama Toko / Usaha` serta `Nama Pemilik`.
- [ ] `POST /api/products` mengembalikan HTTP 200/201 dan menambahkan produk jual baru ke daftar produk toko.
- [ ] `POST /api/stores` mengembalikan HTTP 200/201 dan menambahkan supplier baru milik toko.
- [ ] `POST /api/pricelist/commit` mengembalikan HTTP 200/201 dan menyimpan data supplier beserta daftar harga bahan baku.
- [ ] Typecheck dan lint lulus tanpa error.

---

### US-002: Penyimpanan `Nama Toko / Usaha` Saat Registrasi Akun
**Description:** As a new store owner, I want the shop name I enter during registration to be saved to my profile so that my dashboard and shop settings immediately display my actual shop name.

**Acceptance Criteria:**
- [ ] Endpoint `POST /api/auth/register` membaca field `shop_name` (atau nama field setara dari form registrasi) dan menyimpannya ke profil user.
- [ ] Jika user mendaftar dengan `Nama Toko / Usaha = "Toko QA Baru"`, judul Dasbor menampilkan `"Toko QA Baru"` (bukan fallback `"Toko <Nama Pemilik>"`).
- [ ] Ketika modal `Pengaturan Identitas Toko` dibuka setelah registrasi, kolom `Nama Toko / Usaha` sudah terisi `"Toko QA Baru"`.
- [ ] Fallback `"Toko <Nama Pemilik>"` hanya digunakan jika user benar-benar mengosongkan `Nama Toko / Usaha` (jika field opsional).
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-003: Perbaikan Keandalan Ekstraksi AI Daftar Harga (`extract-pricelist`)
**Description:** As a store owner, I want pasting a supplier pricelist text into the AI extractor to reliably parse items and prices so that I do not get a 502 Bad Gateway error.

**Acceptance Criteria:**
- [ ] Mengidentifikasi dan memperbaiki akar penyebab HTTP 502 pada `POST /api/agent/extract-pricelist` (termasuk konfigurasi model Gemini, parsing JSON output, timeout, atau penanganan error upstream).
- [ ] Input teks daftar harga supplier standar (misalnya daftar bahan dengan satuan dan harga per item) menghasilkan HTTP 200 dengan daftar item terstruktur yang siap ditinjau di UI.
- [ ] Jika terjadi kegagalan layanan AI eksternal, respons memberikan pesan error yang jelas dan aman serta tercatat dengan baik di log AI admin (`/admin/ai-logs`).
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-004: Pesan Status Layanan Ramah Pengguna untuk `migrationPending` (Detail Teknis Khusus Admin)
**Description:** As a store owner, I want to see a user-friendly service notice instead of technical database schema instructions when a backend maintenance condition occurs so that I am not confused by developer jargon.

**Acceptance Criteria:**
- [ ] Pada halaman non-admin (`/` dan `/master`), jika `migrationPending` bernilai `true`, banner tidak lagi menyebut *"pembaruan skema database"*, melainkan pesan ramah pengguna (contoh: *"Sebagian fitur stok dan produk sedang dalam pemeliharaan sistem. Silakan hubungi admin atau coba beberapa saat lagi."*).
- [ ] Ketika `migrationPending` bernilai `true` pada halaman non-admin, tombol aksi simpan/tambah yang pasti gagal dinonaktifkan (*disabled*) dengan keterangan jelas agar user tidak mengisi form panjang lalu gagal.
- [ ] Pada halaman Admin (`/admin/master`), banner peringatan teknis tetap ditampilkan lengkap untuk membantu tim admin/developer melakukan troubleshooting.
- [ ] Ketika skema database sudah sinkron (`migrationPending === false`), tidak ada banner peringatan yang muncul.
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-005: Perhitungan Total Penjualan Otomatis dengan Field `Diskon / Biaya Tambahan`
**Description:** As a store owner, I want the sales total to be automatically calculated from item subtotals plus an explicit discount or extra fee field so that my accounting records never become inconsistent.

**Acceptance Criteria:**
- [ ] Di form pencatatan penjualan (`/income/scan` manual & hasil scan) dan modal edit penjualan, `Total Penjualan` bersifat read-only / dihitung otomatis dengan rumus: `Total = Sum(qty * harga_satuan) - Diskon + Biaya Tambahan` (atau field penyesuaian bertanda `Penyesuaian: Diskon (-) / Biaya Tambahan (+)`).
- [ ] User tidak lagi bisa menimpa `Total Penjualan` secara sembarangan tanpa alasan yang tercatat.
- [ ] Nilai `Diskon` dan/atau `Biaya Tambahan` (jika tidak nol) tersimpan di database dan ditampilkan di modal `Lihat Rincian` penjualan.
- [ ] Validasi mencegah `Total Penjualan` bernilai negatif (`< 0`).
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-006: Edit Rincian Item pada Modal Ubah Penjualan & Koreksi Stok Otomatis
**Description:** As a store owner, I want to add, edit, or remove line items inside the "Ubah Penjualan" modal so that I can fix mistakes in past transactions while keeping total revenue and product stock accurate.

**Acceptance Criteria:**
- [ ] Modal `Ubah Penjualan` di Dasbor menampilkan daftar item transaksi (nama produk, jumlah, harga satuan, subtotal) yang dapat ditambah, diubah jumlah/harganya, atau dihapus (minimal 1 item tersisa).
- [ ] `Total Penjualan` di modal otomatis diperbarui saat item, diskon, atau biaya tambahan diubah.
- [ ] Endpoint `PATCH /api/income/[id]` memperbarui data header transaksi dan rincian item secara atomik/konsisten.
- [ ] Jika jumlah item produk yang terhubung ke stok toko berubah (bertambah, berkurang, atau produk diganti/dihapus), sistem otomatis menghitung selisih stok dan memperbarui stok produk terkait.
- [ ] Setelah disimpan, tabel Riwayat Penjualan, KPI Dasbor, dan stok di `/master` langsung mencerminkan perubahan terbaru.
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-007: Perbaikan Alur Pasca-Simpan & Tombol "Catat Penjualan Lagi" di `/income/scan`
**Description:** As a store owner, I want a clear success state with a "Catat Penjualan Lagi" button after saving a manual sale so that I can record consecutive transactions without reloading the page.

**Acceptance Criteria:**
- [ ] Setelah berhasil menyimpan penjualan manual (`POST /api/income/commit` 200), tab `Catat Penjualan Manual` menampilkan kartu/banner konfirmasi sukses beserta ringkasan transaksi yang baru disimpan.
- [ ] Tersedia tombol **"Catat Penjualan Lagi"** yang mereset form ke kondisi bersih (1 baris item kosong, tanggal hari ini, diskon/biaya 0) dan menampilkannya kembali tanpa refresh halaman.
- [ ] Tersedia tautan cepat **"Lihat di Dasbor"** untuk langsung memeriksa riwayat penjualan.
- [ ] Form manual tidak pernah menghilang menjadi area kosong tanpa aksi lanjutan.
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-008: Contoh Template Teks Daftar Harga & Reset Error Antar-Tab di `/pricelist/upload`
**Description:** As a store owner, I want to see an example pricelist text template and have errors cleared when switching tabs so that I can easily understand the expected input format without stale error messages.

**Acceptance Criteria:**
- [ ] Di tab `Tempel Teks Pesan` pada `/pricelist/upload`, tersedia tombol/blok **"Gunakan Contoh Teks"** (atau contoh format yang bisa diklik untuk mengisi textarea) yang menunjukkan format daftar harga supplier yang valid.
- [ ] Saat user berpindah antar-tab (`Tempel Teks Pesan`, `Unggah Foto`, `Ketik Manual`, `Supplier Saya`), pesan error atau pesan sukses dari tab sebelumnya otomatis dibersihkan.
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-009: Perapihan Header Dasbor, Penempatan Pengaturan Toko, & Copywriting Empty State
**Description:** As a store owner, I want a clean dashboard header with one primary CTA, intuitive shop settings placement, and accurate empty-state copy so that the dashboard feels uncluttered and trustworthy.

**Acceptance Criteria:**
- [ ] Di header kanan atas Dasbor (`/`), tombol aksi disederhanakan menjadi **1 CTA utama (`Catat Penjualan`)** dan tombol sekunder/ikon **`Pengaturan Toko`** (menghapus redundansi tombol `Stok & Produk` dan `Bahan & Supplier` yang sudah ada di Sidebar dan kartu section), sehingga tidak wrap menjadi 2 baris pada layar desktop standar (`>= 1024px`).
- [ ] Tombol `Pengaturan Toko` dipindahkan dari sebelah judul `"Riwayat Catatan Toko Saya"` ke header Dasbor (atau profil sidebar).
- [ ] Pada kartu KPI `Stok Produk Jual`, jika jumlah produk adalah `0`, subteks menampilkan `"Belum ada produk jual"` (bukan `"Seluruh stok produk masih aman"`).
- [ ] Tampilan tetap rapi pada viewport desktop dan mobile (`390×844`).
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-010: Konsistensi Bahasa Indonesia (Halaman 404 Kustom & UX Form Login/Register)
**Description:** As an Indonesian user, I want all error pages and authentication form validations to be in Indonesian with clean form state handling so that the app feels cohesive and professional.

**Acceptance Criteria:**
- [ ] Membuat halaman `src/app/not-found.tsx` berbahasa Indonesia (judul, deskripsi ramah pengguna, dan tombol **"Kembali ke Dasbor"**).
- [ ] Pada `/login`, validasi form `Masuk` dan `Daftar Toko` menggunakan validasi kustom berbahasa Indonesia (`noValidate` pada `<form>` + pesan error inline berbahasa Indonesia, misalnya *"Kata sandi minimal 6 karakter."*), sehingga tooltip bawaan browser berbahasa Inggris tidak muncul.
- [ ] Berpindah antara tab `Masuk` dan `Daftar Toko` mereset pesan error serta input sensitif (`password`, `konfirmasi password`) agar data percobaan gagal tidak terbawa.
- [ ] Form `Daftar Toko` menampilkan petunjuk syarat kata sandi (minimal 6 karakter), field **Konfirmasi Kata Sandi** (dengan validasi kecocokan), serta tombol toggle **lihat/sembunyikan kata sandi** pada input password di kedua tab.
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-011: Perbaikan Aksesibilitas Form (`id`/`name`) & Reset State Tombol Logout
**Description:** As a user, I want form inputs to be properly labeled for accessibility/autofill and the logout button to reset cleanly on re-login so that there are no console warnings or stuck UI states.

**Acceptance Criteria:**
- [ ] Seluruh elemen `<input>`, `<select>`, dan `<textarea>` di `/master` dan `/pricelist/upload` memiliki atribut `id` dan `name` yang unik serta terhubung dengan `<label htmlFor="...">` (atau `aria-label` bila tanpa label visual).
- [ ] Tidak ada lagi peringatan DevTools `A form field element should have an id or name attribute` pada halaman `/master` dan `/pricelist/upload`.
- [ ] Saat user logout lalu login kembali dalam sesi browser yang sama, tombol logout di Sidebar tampil aktif (`Keluar`), tidak tertahan pada state disabled `Keluar...`.
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-012: Filter Rentang Tanggal, Pagination, & Ekspor Laporan (CSV/Excel) pada Riwayat Catatan
**Description:** As a store owner, I want to filter my transaction history by date range, browse older records with pagination, and export reports to CSV/Excel so that I can review monthly bookkeeping outside the app.

**Acceptance Criteria:**
- [ ] Di bagian Riwayat Catatan pada Dasbor (`/`), tersedia kontrol filter rentang tanggal (`Dari Tanggal` dan `Sampai Tanggal`) beserta preset cepat (mis. *Hari Ini*, *7 Hari Terakhir*, *Bulan Ini*, *Semua*).
- [ ] Riwayat Penjualan dan Riwayat Harga Bahan mendukung **pagination** (mis. 15 item per halaman dengan tombol `Sebelumnya` / `Berikutnya` serta info jumlah total data), menggantikan batas statis 15 data terbaru saja.
- [ ] Tersedia tombol **Ekspor CSV** (dan opsional `.xlsx` yang kompatibel dengan Excel, dengan UTF-8 BOM agar format Rupiah/teks rapi di Excel) yang mengekspor data sesuai filter tanggal aktif.
- [ ] Jika filter menghasilkan 0 data, tampilkan empty state yang jelas dengan tombol *"Reset Filter"*.
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

### US-013: Riwayat Mutasi Stok (*Stock Movement Log*)
**Description:** As a store owner, I want to view a chronological log of stock changes for my products so that I can audit initial stock, restocks, sales deductions, edit adjustments, and deletions.

**Acceptance Criteria:**
- [ ] Menambahkan tabel/skema pencatatan mutasi stok (minimal menyimpan: `product_id`, `user_id`, `change_amount`, `stock_before`, `stock_after`, `reason_type` seperti `initial_stock` | `manual_adjustment` | `sale_deduction` | `sale_edit_adjustment` | `sale_delete_restore`, `reference_id`, `note`, `created_at`).
- [ ] Setiap operasi yang mengubah stok produk (tambah produk dengan stok awal, ubah stok manual/restock, simpan penjualan, ubah item penjualan, hapus penjualan) otomatis mencatat baris mutasi stok.
- [ ] Di halaman `/master`, tersedia tab atau drawer/modal **"Riwayat Mutasi Stok"** (bisa dilihat per produk maupun keseluruhan) yang menampilkan tanggal, nama produk, jenis mutasi, perubahan (`+` / `-`), stok akhir, dan keterangan.
- [ ] Riwayat mutasi mendukung filter per produk dan pagination/batas tampilan yang rapi.
- [ ] Typecheck dan lint lulus tanpa error.
- [ ] Verify in browser using dev-browser skill.

---

## 4. Functional Requirements

- **FR-1:** Sistem harus memastikan migrasi database terbaru sudah diterapkan sehingga endpoint `PATCH /api/profile`, `POST /api/products`, `POST /api/stores`, dan `POST /api/pricelist/commit` berjalan normal tanpa HTTP 500.
- **FR-2:** Saat registrasi (`POST /api/auth/register`), sistem harus menyimpan `shop_name` ke profil toko dan menampilkannya di Dasbor serta modal Pengaturan Toko.
- **FR-3:** Endpoint `POST /api/agent/extract-pricelist` harus berhasil mem-parsing teks daftar harga supplier standar menjadi struktur JSON item tanpa mengembalikan HTTP 502.
- **FR-4:** Banner `migrationPending` di halaman non-admin harus menampilkan pesan pemeliharaan ramah pengguna dan menonaktifkan aksi simpan yang terdampak; pesan teknis migrasi hanya ditampilkan di area Admin.
- **FR-5:** Perhitungan `Total Penjualan` pada pencatatan dan pengubahan penjualan harus otomatis dari jumlah subtotal item ditambah penyesuaian eksplisit (`Diskon` dan/atau `Biaya Tambahan`), tanpa override total bebas.
- **FR-6:** Modal `Ubah Penjualan` harus mendukung tambah, edit, dan hapus baris item serta memperbarui stok produk terkait secara otomatis berdasarkan selisih kuantitas.
- **FR-7:** Setelah simpan penjualan manual sukses di `/income/scan`, UI harus menampilkan state sukses dengan tombol **"Catat Penjualan Lagi"** yang mereset form.
- **FR-8:** Tab `Tempel Teks Pesan` di `/pricelist/upload` harus menyediakan contoh template teks daftar harga, dan perpindahan tab harus membersihkan pesan error/sukses sebelumnya.
- **FR-9:** Header Dasbor harus disederhanakan menjadi 1 CTA utama (`Catat Penjualan`) + tombol `Pengaturan Toko`, dan KPI stok kosong harus menampilkan `"Belum ada produk jual"`.
- **FR-10:** Aplikasi harus memiliki halaman 404 kustom berbahasa Indonesia, validasi form login/register kustom berbahasa Indonesia, field konfirmasi password saat daftar, toggle lihat password, dan reset state saat pindah tab auth.
- **FR-11:** Semua field form di `/master` dan `/pricelist/upload` harus memiliki atribut `id` dan `name` yang valid, serta tombol logout di Sidebar harus mereset state loading setelah proses logout selesai.
- **FR-12:** Riwayat Catatan di Dasbor harus mendukung filter rentang tanggal, pagination, dan ekspor laporan ke CSV (kompatibel Excel dengan UTF-8 BOM).
- **FR-13:** Sistem harus mencatat setiap perubahan stok ke dalam log mutasi stok dan menampilkannya di halaman `/master`.

---

## 5. Non-Goals (Out of Scope)

- Tidak membangun sistem multi-cabang (*multi-outlet*) atau manajemen peran kasir/staf baru di luar peran yang sudah ada (`Pemilik` dan `Admin`).
- Tidak menambahkan integrasi payment gateway, pencetakan struk termal Bluetooth, atau sinkronisasi marketplace eksternal.
- Tidak mengubah arsitektur autentikasi dari Supabase Auth ke penyedia lain.
- Tidak menambahkan ekspor format PDF ber-layout kompleks pada iterasi ini (fokus pada ekspor CSV/Excel yang cepat dan andal untuk pembukuan).

---

## 6. Design Considerations

- **Konsistensi Visual:** Pertahankan palet warna warm-neutral KasNiaga Ops (`#1C1917`, `#57534E`, aksen amber/emerald) serta komponen card, modal, dan badge yang sudah ada.
- **Header Dasbor:** Gunakan layout `flex` yang tidak memaksa tombol wrap ke 2 baris pada lebar desktop (`>= 1024px`) dengan hanya 1 tombol primary (`Catat Penjualan`) dan 1 tombol secondary/ghost (`Pengaturan Toko`).
- **Form Penjualan:** Tampilkan ringkasan perhitungan secara vertikal dan jelas: `Subtotal Item` → `Diskon (-)` → `Biaya Tambahan (+)` → **`Total Penjualan` (read-only, bold)**.
- **Empty States & Alerts:** Setiap state kosong dan pesan error wajib menggunakan bahasa Indonesia yang natural, singkat, dan menyertakan aksi lanjutan (CTA).

---

## 7. Technical Considerations

- **File & Area Terdampak Utama:**
  - Auth & Profile: `src/app/api/auth/register/route.ts`, `src/app/api/profile/route.ts`, halaman `/login`, komponen Sidebar logout.
  - Dasbor & Penjualan: `src/app/(app)/page.tsx`, `src/app/api/income/commit/route.ts`, `src/app/api/income/[id]/route.ts`, komponen modal edit/rincian penjualan & `/income/scan`.
  - Master Produk & Mutasi Stok: `src/app/(app)/master/page.tsx`, `src/components/master/MasterDataClient.tsx`, `src/app/api/products/route.ts`, tabel baru `stock_movements` (via migrasi Supabase + RLS untuk isolasi per user/toko).
  - Bahan, Supplier, & AI: `src/components/pricelist/PricelistUploadClient.tsx`, `src/app/api/agent/extract-pricelist/route.ts`, `src/lib/gemini.ts`, `src/app/api/pricelist/commit/route.ts`, `src/app/api/stores/route.ts`.
  - Routing & Global: `src/app/not-found.tsx`, `src/components/admin/AdminMasterClient.tsx`.
- **Migrasi Database & RLS:** Pastikan migrasi baru (untuk kolom `discount`/`extra_fee` pada transaksi penjualan jika belum ada, serta tabel `stock_movements`) menyertakan Row Level Security (RLS) policy sehingga pemilik toko hanya dapat membaca dan menulis data miliknya sendiri.
- **Ekspor CSV:** Tambahkan UTF-8 BOM (`\uFEFF`) di awal file CSV agar Microsoft Excel di Windows langsung membaca karakter dan pemisah dengan benar.
- **Koreksi Stok Atomik:** Saat mengubah atau menghapus transaksi penjualan, gunakan perhitungan delta kuantitas per `product_id` agar stok tidak terpotong ganda atau melenceng.

---

## 8. Success Metrics

- **0 error HTTP 500** pada pengujian end-to-end seluruh endpoint inti (`profile`, `products`, `stores`, `pricelist/commit`, `income`).
- **100% tingkat keberhasilan** ekstraksi AI daftar harga pada set uji teks daftar harga supplier standar (0 error HTTP 502).
- **0 selisih akuntansi** antara rincian item (+ diskon/biaya tambahan) dan total penjualan setelah pembuatan maupun pengubahan transaksi.
- **0 peringatan console DevTools** terkait `id`/`name` form pada halaman `/master` dan `/pricelist/upload`.
- **100% konsistensi bahasa Indonesia** pada halaman 404, pesan validasi form, empty state, dan banner status layanan untuk pemilik toko.

---

## 9. Open Questions

- Apakah ekspor laporan cukup dalam format **CSV (UTF-8 BOM, siap buka di Excel)** saja, atau perlu file biner **`.xlsx`** dengan library tambahan (seperti `exceljs` / `xlsx`)?
- Untuk field penyesuaian penjualan di US-005, apakah lebih disukai **2 field terpisah** (`Diskon` dan `Biaya Tambahan`) atau **1 field dropdown** (`Tipe: Diskon / Biaya Tambahan` + `Nominal`) agar form lebih ringkas di layar mobile?
- Apakah mutasi stok (`stock_movements`) juga perlu dapat diekspor ke CSV pada iterasi ini atau cukup tampil di halaman `/master` terlebih dahulu?
