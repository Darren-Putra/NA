-- Jalankan SETELAH schema.sql. Aman dijalankan berulang.
create table if not exists public.agent_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.agent_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.agent_sessions(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user','model')),
  content text not null,
  steps jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create table if not exists public.agent_actions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.agent_sessions(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','failed')),
  result jsonb,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

alter table public.agent_actions drop constraint if exists agent_actions_type_check;
alter table public.agent_actions add constraint agent_actions_type_check
  check (type in ('kirim_pesanan','ubah_harga','ubah_data','tambah_data','hapus_harga','beli_stok','jual_stok','stok_keluar'));

do $$
declare t text;
begin
  foreach t in array array['agent_sessions','agent_messages','agent_actions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_own', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t || '_own', t);
  end loop;
end $$;

notify pgrst, 'reload schema';