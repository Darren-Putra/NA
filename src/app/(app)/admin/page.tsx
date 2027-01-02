import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { StatCard } from '@/components/ui/StatCard';

async function Loader() {
  const current = await getCurrentProfile();
  if (!current || !current.profile.is_active || current.profile.role !== 'admin') redirect('/');
  const { data, error } = await (await createClient()).rpc('admin_overview');
  if (error) return <p role="alert">Gagal memuat ringkasan. Sudah menjalankan schema.sql?</p>;
  const s = data as Record<string, number>;
  const cards = [
    ['Total akun', s.akun], ['Akun aktif', s.aktif], ['Daftar 7 hari terakhir', s.baru],
    ['Admin', s.admin], ['Panggilan AI 24 jam', s.panggilan], ['Token 24 jam', s.token], ['Baca foto gagal 7 hari', s.gagal],
  ] as const;
  return (
    <div className="space-y-5">
      <h1 className="text-[32px] font-semibold text-ink">Ringkasan Admin</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value]) => <StatCard key={label} label={label} value={Number(value).toLocaleString('id-ID')} />)}
      </div>
    </div>
  );
}

export default function AdminHomePage() {
  return (
    <Suspense fallback={<p role="status">Memuat...</p>}>
      <Loader />
    </Suspense>
  );
}