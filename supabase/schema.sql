-- KasNiaga Ops - Database Schema (Multi-Toko per Pengguna)
-- Skrip idempoten: aman dijalankan pada proyek baru maupun pembaruan dari skema lama.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  shop_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Supplier tempat pemilik toko membeli bahan mentah / kebutuhan
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  name text not null,
  location text,
  contact text,
  created_at timestamptz not null default now()
);

-- Produk yang dijual di toko milik pengguna beserta stok dan harga jualnya
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  name text not null,
  aliases text[] not null default '{}',
  unit text not null default 'pcs',
  stock numeric not null default 0,
  default_price numeric,
  created_at timestamptz not null default now()
);

-- Catatan harga beli bahan mentah / kebutuhan dari supplier (terpisah dari produk jual)
create table if not exists public.price_entries (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  raw_product_name text not null,
  price numeric not null,
  unit text,
  is_price_anomaly boolean not null default false,
  anomaly_note text,
  recorded_at timestamptz not null default now(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'verified' check (status in ('verified', 'needs_review'))
);

-- Catatan buku penjualan harian toko
create table if not exists public.income_logs (
  id uuid primary key default gen_random_uuid(),
  date date not null default current_date,
  image_url text,
  raw_text text,
  discount_amount numeric not null default 0,
  extra_fee_amount numeric not null default 0,
  total_amount numeric not null default 0,
  status text not null default 'verified' check (status in ('verified', 'needs_review')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  edited_by uuid references public.profiles(id) on delete set null,
  ai_original_json jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.income_items (
  id uuid primary key default gen_random_uuid(),
  income_log_id uuid not null references public.income_logs(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  raw_item_name text not null,
  qty numeric not null default 1,
  unit_price numeric not null default 0,
  subtotal numeric not null default 0,
  is_unknown_product boolean not null default false
);

create table if not exists public.ai_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  endpoint text not null check (endpoint in ('extract_pricelist', 'extract_income')),
  model text not null,
  status text not null check (status in ('success', 'error')),
  error_message text,
  items_extracted integer not null default 0,
  items_edited integer not null default 0,
  latency_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_settings (
  id int primary key default 1 check (id = 1),
  pricelist_prompt text not null,
  income_prompt text not null,
  fuzzy_threshold numeric not null default 0.7,
  price_anomaly_percent numeric not null default 35,
  updated_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  change_amount numeric not null,
  stock_before numeric not null,
  stock_after numeric not null,
  reason_type text not null check (
    reason_type in (
      'initial_stock',
      'manual_adjustment',
      'sale_deduction',
      'sale_edit_adjustment',
      'sale_delete_restore'
    )
  ),
  reference_id uuid,
  note text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 1B. MIGRASI KOLOM BARU (UNTUK DATABASE YANG SUDAH ADA)
-- ============================================================================

alter table public.profiles add column if not exists shop_name text;
alter table public.stores add column if not exists owner_id uuid references public.profiles(id) on delete cascade;
alter table public.products add column if not exists owner_id uuid references public.profiles(id) on delete cascade;
alter table public.products add column if not exists stock numeric not null default 0;
alter table public.income_logs add column if not exists discount_amount numeric not null default 0;
alter table public.income_logs add column if not exists extra_fee_amount numeric not null default 0;

-- Hubungkan data lama yang belum memiliki owner_id ke pemilik pertama / pembuatnya
update public.stores s
set owner_id = coalesce(
  (select pe.created_by from public.price_entries pe where pe.store_id = s.id limit 1),
  (select id from public.profiles order by created_at asc limit 1)
)
where s.owner_id is null;

update public.products p
set owner_id = (select id from public.profiles order by created_at asc limit 1)
where p.owner_id is null;

-- Pastikan semua data lama berstatus verified (tanpa antrean approval)
update public.price_entries set status = 'verified', product_id = null where status <> 'verified' or product_id is not null;
update public.income_logs set status = 'verified' where status <> 'verified';

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

create index if not exists idx_products_owner_id on public.products(owner_id);
create index if not exists idx_stores_owner_id on public.stores(owner_id);
create index if not exists idx_price_entries_created_by on public.price_entries(created_by);
create index if not exists idx_price_entries_store_id on public.price_entries(store_id);
create index if not exists idx_income_logs_created_by on public.income_logs(created_by);
create index if not exists idx_income_items_income_log_id on public.income_items(income_log_id);
create index if not exists idx_income_logs_date on public.income_logs(date);
create index if not exists idx_products_aliases_gin on public.products using gin (aliases);
create index if not exists idx_stock_movements_product_id on public.stock_movements(product_id);
create index if not exists idx_stock_movements_user_id on public.stock_movements(user_id);
create index if not exists idx_stock_movements_created_at on public.stock_movements(created_at desc);

-- ============================================================================
-- 3. SEED DEFAULT EXTRACTION SETTINGS
-- ============================================================================

insert into public.ai_settings (
  id,
  pricelist_prompt,
  income_prompt,
  fuzzy_threshold,
  price_anomaly_percent
)
values (
  1,
  'Anda adalah asisten pencatatan harga belanja bahan baku dan kebutuhan toko di Indonesia. Ekstrak nama toko supplier, lokasi, kontak, serta semua item bahan atau kebutuhan beserta harga beli (angka murni dalam Rupiah tanpa simbol atau pemisah ribuan) dan satuan (misalnya kg, pcs, dus, liter, sak, ikat). Jika nama supplier, lokasi, atau kontak tidak ditemukan, isi string kosong.',
  'Anda adalah asisten pembacaan buku catatan penjualan harian toko di Indonesia. Baca seluruh tulisan secara teliti dan ekstrak tanggal penjualan (format YYYY-MM-DD, atau null jika tidak tertulis), teks mentah hasil bacaan, total penjualan (angka murni Rupiah), serta daftar barang yang terjual (nama barang sesuai tulisan, jumlah/qty, harga satuan, dan subtotal). Jika hanya tertulis jumlah dan subtotal, hitung harga satuannya.',
  0.7,
  35
)
on conflict (id) do nothing;

-- ============================================================================
-- 4. FUNCTIONS & TRIGGERS
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, shop_name, role, is_active)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'shop_name', '')), ''),
    'user',
    true
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.is_active is distinct from old.is_active then
      raise exception 'Tidak diizinkan mengubah peran atau status aktif akun sendiri';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_privilege_escalation on public.profiles;
create trigger trg_prevent_profile_privilege_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) - ISOLASI PER PEMILIK TOKO + AKSES ADMIN
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.price_entries enable row level security;
alter table public.income_logs enable row level security;
alter table public.income_items enable row level security;
alter table public.ai_logs enable row level security;
alter table public.ai_settings enable row level security;
alter table public.stock_movements enable row level security;

-- profiles
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- stores (supplier bahan baku milik masing-masing pemilik toko)
drop policy if exists "stores_select_authenticated" on public.stores;
drop policy if exists "stores_insert_authenticated" on public.stores;
drop policy if exists "stores_update_authenticated" on public.stores;
drop policy if exists "stores_delete_admin" on public.stores;
drop policy if exists "stores_select_own_or_admin" on public.stores;
drop policy if exists "stores_insert_own_or_admin" on public.stores;
drop policy if exists "stores_update_own_or_admin" on public.stores;
drop policy if exists "stores_delete_own_or_admin" on public.stores;

create policy "stores_select_own_or_admin"
  on public.stores for select
  to authenticated
  using (owner_id = auth.uid() or public.is_admin());

create policy "stores_insert_own_or_admin"
  on public.stores for insert
  to authenticated
  with check (owner_id = auth.uid() or public.is_admin());

create policy "stores_update_own_or_admin"
  on public.stores for update
  to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

create policy "stores_delete_own_or_admin"
  on public.stores for delete
  to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- products (stok & produk jualan milik masing-masing pemilik toko)
drop policy if exists "products_select_authenticated" on public.products;
drop policy if exists "products_insert_authenticated" on public.products;
drop policy if exists "products_update_authenticated" on public.products;
drop policy if exists "products_delete_admin" on public.products;
drop policy if exists "products_select_own_or_admin" on public.products;
drop policy if exists "products_insert_own_or_admin" on public.products;
drop policy if exists "products_update_own_or_admin" on public.products;
drop policy if exists "products_delete_own_or_admin" on public.products;

create policy "products_select_own_or_admin"
  on public.products for select
  to authenticated
  using (owner_id = auth.uid() or public.is_admin());

create policy "products_insert_own_or_admin"
  on public.products for insert
  to authenticated
  with check (owner_id = auth.uid() or public.is_admin());

create policy "products_update_own_or_admin"
  on public.products for update
  to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

create policy "products_delete_own_or_admin"
  on public.products for delete
  to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- price_entries (harga bahan mentah milik masing-masing pemilik toko)
drop policy if exists "price_entries_select_authenticated" on public.price_entries;
drop policy if exists "price_entries_select_own_or_admin" on public.price_entries;
drop policy if exists "price_entries_insert_own" on public.price_entries;
drop policy if exists "price_entries_update_own_or_admin" on public.price_entries;
drop policy if exists "price_entries_delete_own_or_admin" on public.price_entries;

create policy "price_entries_select_own_or_admin"
  on public.price_entries for select
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

create policy "price_entries_insert_own"
  on public.price_entries for insert
  to authenticated
  with check (created_by = auth.uid() or public.is_admin());

create policy "price_entries_update_own_or_admin"
  on public.price_entries for update
  to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

create policy "price_entries_delete_own_or_admin"
  on public.price_entries for delete
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- income_logs (catatan penjualan harian milik masing-masing pemilik toko)
drop policy if exists "income_logs_select_authenticated" on public.income_logs;
drop policy if exists "income_logs_select_own_or_admin" on public.income_logs;
drop policy if exists "income_logs_insert_own" on public.income_logs;
drop policy if exists "income_logs_update_own_or_admin" on public.income_logs;
drop policy if exists "income_logs_delete_own_or_admin" on public.income_logs;

create policy "income_logs_select_own_or_admin"
  on public.income_logs for select
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

create policy "income_logs_insert_own"
  on public.income_logs for insert
  to authenticated
  with check (created_by = auth.uid() or public.is_admin());

create policy "income_logs_update_own_or_admin"
  on public.income_logs for update
  to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

create policy "income_logs_delete_own_or_admin"
  on public.income_logs for delete
  to authenticated
  using (created_by = auth.uid() or public.is_admin());

-- income_items (mengikuti kepemilikan income_logs)
drop policy if exists "income_items_select_via_parent" on public.income_items;
drop policy if exists "income_items_insert_via_parent" on public.income_items;
drop policy if exists "income_items_update_via_parent" on public.income_items;
drop policy if exists "income_items_delete_via_parent" on public.income_items;

create policy "income_items_select_via_parent"
  on public.income_items for select
  to authenticated
  using (
    exists (
      select 1 from public.income_logs l
      where l.id = income_items.income_log_id
        and (l.created_by = auth.uid() or public.is_admin())
    )
  );

create policy "income_items_insert_via_parent"
  on public.income_items for insert
  to authenticated
  with check (
    exists (
      select 1 from public.income_logs l
      where l.id = income_items.income_log_id
        and (l.created_by = auth.uid() or public.is_admin())
    )
  );

create policy "income_items_update_via_parent"
  on public.income_items for update
  to authenticated
  using (
    exists (
      select 1 from public.income_logs l
      where l.id = income_items.income_log_id
        and (l.created_by = auth.uid() or public.is_admin())
    )
  )
  with check (
    exists (
      select 1 from public.income_logs l
      where l.id = income_items.income_log_id
        and (l.created_by = auth.uid() or public.is_admin())
    )
  );

create policy "income_items_delete_via_parent"
  on public.income_items for delete
  to authenticated
  using (
    exists (
      select 1 from public.income_logs l
      where l.id = income_items.income_log_id
        and (l.created_by = auth.uid() or public.is_admin())
    )
  );

-- ai_logs
drop policy if exists "ai_logs_insert_own" on public.ai_logs;
drop policy if exists "ai_logs_select_own_or_admin" on public.ai_logs;
drop policy if exists "ai_logs_update_own_or_admin" on public.ai_logs;

create policy "ai_logs_insert_own"
  on public.ai_logs for insert
  to authenticated
  with check (user_id = auth.uid() or user_id is null);

create policy "ai_logs_select_own_or_admin"
  on public.ai_logs for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "ai_logs_update_own_or_admin"
  on public.ai_logs for update
  to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- ai_settings
drop policy if exists "ai_settings_select_authenticated" on public.ai_settings;
drop policy if exists "ai_settings_update_admin" on public.ai_settings;

create policy "ai_settings_select_authenticated"
  on public.ai_settings for select
  to authenticated
  using (true);

create policy "ai_settings_update_admin"
  on public.ai_settings for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- stock_movements (riwayat mutasi stok per pemilik toko)
drop policy if exists "stock_movements_select_own_or_admin" on public.stock_movements;
drop policy if exists "stock_movements_insert_own_or_admin" on public.stock_movements;

create policy "stock_movements_select_own_or_admin"
  on public.stock_movements for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "stock_movements_insert_own_or_admin"
  on public.stock_movements for insert
  to authenticated
  with check (user_id = auth.uid() or public.is_admin());

-- ============================================================================
-- 6. STORAGE BUCKET & POLICIES
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', false)
on conflict (id) do nothing;

drop policy if exists "uploads_select_authenticated" on storage.objects;
create policy "uploads_select_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists "uploads_insert_authenticated" on storage.objects;
create policy "uploads_insert_authenticated"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'uploads' and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists "uploads_update_authenticated" on storage.objects;
create policy "uploads_update_authenticated"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists "uploads_delete_authenticated" on storage.objects;
create policy "uploads_delete_authenticated"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[2] = auth.uid()::text);

-- ============================================================================
-- 7. Cashflow
-- ============================================================================
create table if not exists public.cash_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  date date not null default current_date,
  type text not null check (type in ('masuk','keluar')),
  category text not null,
  note text not null default '',
  amount numeric not null check (amount > 0),
  created_at timestamptz not null default now()
);
alter table public.cash_entries enable row level security;
drop policy if exists cash_own on public.cash_entries;
create policy cash_own on public.cash_entries for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ============================================================================
-- 8. Pembukuan
-- ============================================================================
alter table public.products add column if not exists avg_cost numeric;
alter table public.income_items add column if not exists unit_cost numeric;
alter table public.cash_entries add column if not exists product_id uuid references public.products(id) on delete set null;
alter table public.cash_entries add column if not exists stock_qty numeric;
alter table public.cash_entries add column if not exists unit_cost numeric;

-- Modal dikunci saat barang terjual, supaya laba lama tidak berubah.
create or replace function public.set_unit_cost() returns trigger language plpgsql as $$
begin
  if new.unit_cost is null then
    select avg_cost into new.unit_cost from public.products where id = new.product_id;
  end if;
  return new;
end $$;
drop trigger if exists trg_unit_cost on public.income_items;
create trigger trg_unit_cost before insert on public.income_items for each row execute function public.set_unit_cost();

-- Stok, modal rata-rata, kas keluar, dan harga supplier tersimpan bersama atau tidak sama sekali.
create or replace function public.record_purchase(
  p_product uuid, p_supplier text, p_qty numeric, p_unit text, p_content numeric, p_price numeric, p_date date
) returns void language plpgsql security invoker set search_path = public as $$
declare prod products; v_store uuid; v_add numeric; v_cost numeric; v_old numeric;
begin
  if p_qty <= 0 or p_content <= 0 or p_price <= 0 then raise exception 'Jumlah, isi, dan harga harus lebih dari 0'; end if;
  select * into prod from products where id = p_product and owner_id = auth.uid() for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  select id into v_store from stores where owner_id = auth.uid() and lower(name) = lower(trim(p_supplier)) limit 1;
  if v_store is null then
    insert into stores (owner_id, name) values (auth.uid(), trim(p_supplier)) returning id into v_store;
  end if;
  v_add := p_qty * p_content;
  v_cost := p_price / p_content;
  v_old := greatest(prod.stock, 0);
  update products set stock = prod.stock + v_add,
    avg_cost = (v_old * coalesce(prod.avg_cost, v_cost) + v_add * v_cost) / (v_old + v_add)
    where id = prod.id;
  insert into stock_movements (product_id, user_id, change_amount, stock_before, stock_after, reason_type, note)
    values (prod.id, auth.uid(), v_add, prod.stock, prod.stock + v_add, 'manual_adjustment', 'Pembelian dari ' || trim(p_supplier));
  insert into cash_entries (owner_id, date, type, category, note, amount, product_id, stock_qty, unit_cost)
    values (auth.uid(), p_date, 'keluar', 'Belanja stok',
      p_qty || ' ' || p_unit || ' ' || prod.name || ' dari ' || trim(p_supplier), p_qty * p_price, prod.id, v_add, v_cost);
  insert into price_entries (store_id, raw_product_name, price, unit, created_by)
    values (v_store, prod.name, round(v_cost, 2), prod.unit, auth.uid());
end $$;

-- Pembelian stok tidak boleh dihapus.
drop function if exists public.cancel_purchase(uuid);
drop policy if exists cash_keep_purchase on public.cash_entries;
create policy cash_keep_purchase on public.cash_entries
  as restrictive for delete to authenticated
  using (stock_qty is null);

-- ============================================================================
-- 9. Data usaha hanya untuk pemiliknya (admin tidak punya akses)
-- ============================================================================
do $$
declare p record; t text; cond text;
begin
  for p in select tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('stores','products','price_entries','income_logs','income_items','stock_movements')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;

  foreach t in array array['stores','products','price_entries','income_logs','income_items'] loop
    cond := case t
      when 'stores' then 'owner_id = auth.uid()'
      when 'products' then 'owner_id = auth.uid()'
      when 'income_items' then 'exists (select 1 from public.income_logs l where l.id = income_log_id and l.created_by = auth.uid())'
      else 'created_by = auth.uid()'
    end;
    execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s)', t || '_owner', t, cond, cond);
  end loop;
end $$;

create policy stock_movements_read on public.stock_movements
  for select to authenticated using (user_id = auth.uid());
create policy stock_movements_add on public.stock_movements
  for insert to authenticated with check (user_id = auth.uid());

notify pgrst, 'reload schema';

-- ============================================================================
-- 10. Penjualan dan barang keluar
-- ============================================================================
alter table public.stock_movements add column if not exists is_loss boolean not null default false;
alter table public.stock_movements add column if not exists unit_cost numeric;

-- p_reason kosong = terjual. Terisi = barang keluar tanpa uang (rusak, hilang, kedaluwarsa).
create or replace function public.record_stock_out(p_product uuid, p_qty numeric, p_date date, p_reason text default null)
returns void language plpgsql security invoker set search_path = public as $$
declare prod products; v_log uuid; v_total numeric;
begin
  if p_qty <= 0 then raise exception 'Jumlah harus lebih dari 0'; end if;
  select * into prod from products where id = p_product and owner_id = auth.uid() for update;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  if prod.stock < p_qty then raise exception 'Stok tidak cukup, tersisa %', prod.stock; end if;

  if p_reason is null then
    if coalesce(prod.default_price, 0) <= 0 then raise exception 'Harga jual produk belum diisi'; end if;
    v_total := p_qty * prod.default_price;
    insert into income_logs (date, total_amount, raw_text, created_by)
      values (p_date, v_total, 'Dicatat lewat asisten', auth.uid()) returning id into v_log;
    insert into income_items (income_log_id, product_id, raw_item_name, qty, unit_price, subtotal)
      values (v_log, prod.id, prod.name, p_qty, prod.default_price, v_total);
  end if;

  update products set stock = stock - p_qty where id = prod.id;
  insert into stock_movements (product_id, user_id, change_amount, stock_before, stock_after, reason_type, reference_id, note, is_loss, unit_cost)
    values (prod.id, auth.uid(), -p_qty, prod.stock, prod.stock - p_qty,
      case when p_reason is null then 'sale_deduction' else 'manual_adjustment' end,
      v_log, coalesce(p_reason, 'Terjual (lewat asisten)'), p_reason is not null, prod.avg_cost);
end $$;

-- ============================================================================
-- 11. Pemakaian token AI
-- ============================================================================
create table if not exists public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  feature text not null,
  model text not null,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.ai_usage enable row level security;
drop policy if exists ai_usage_add on public.ai_usage;
create policy ai_usage_add on public.ai_usage for insert to authenticated with check (user_id = auth.uid());

-- Admin hanya menerima jumlah token, tanpa isi percakapan.
create or replace function public.admin_token_usage(p_days int default 30)
returns table (pengguna text, fitur text, model text, panggilan bigint, token_masuk bigint, token_keluar bigint)
language sql security definer stable set search_path = public as $$
  select coalesce(nullif(p.shop_name, ''), p.full_name, 'Pengguna'), u.feature, u.model,
    count(*), sum(u.prompt_tokens), sum(u.completion_tokens)
  from ai_usage u join profiles p on p.id = u.user_id
  where public.is_admin() and u.created_at >= now() - make_interval(days => p_days)
  group by u.user_id, p.shop_name, p.full_name, u.feature, u.model
  order by sum(u.prompt_tokens + u.completion_tokens) desc;
$$;

notify pgrst, 'reload schema';

-- ============================================================================
-- 12. Pengaturan aplikasi dan ringkasan admin
-- ============================================================================
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  registration_open boolean not null default true,
  agent_enabled boolean not null default true,
  market_price_enabled boolean not null default true,
  daily_message_limit int not null default 100,
  max_agent_steps int not null default 8,
  announcement text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
alter table public.app_settings enable row level security;
drop policy if exists app_settings_read on public.app_settings;
create policy app_settings_read on public.app_settings for select to authenticated using (true);
drop policy if exists app_settings_edit on public.app_settings;
create policy app_settings_edit on public.app_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Hanya angka agregat, tanpa data usaha.
create or replace function public.admin_overview() returns json
language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Khusus admin'; end if;
  return json_build_object(
    'akun', (select count(*) from profiles),
    'aktif', (select count(*) from profiles where is_active),
    'baru', (select count(*) from profiles where created_at >= now() - interval '7 days'),
    'admin', (select count(*) from profiles where role = 'admin'),
    'panggilan', (select count(*) from ai_usage where created_at >= now() - interval '1 day'),
    'token', (select coalesce(sum(prompt_tokens + completion_tokens), 0) from ai_usage where created_at >= now() - interval '1 day'),
    'gagal', (select count(*) from ai_logs where status = 'error' and created_at >= now() - interval '7 days'));
end $$;

notify pgrst, 'reload schema';