import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { AdminUsers } from '@/components/admin/AdminUsers';

// Admin hanya mengelola akun. Data usaha toko sengaja tidak dibaca.
async function Loader() {
  const current = await getCurrentProfile();
  if (!current || !current.profile.is_active || current.profile.role !== 'admin') redirect('/');

  const db = await createClient();
  const { data, error } = await db.from('profiles')
    .select('id, full_name, shop_name, role, is_active').order('created_at', { ascending: false });
  if (error) return <p role="alert">Gagal memuat akun.</p>;

  const emails = new Map<string, string>();
  try {
    const { data: auth } = await createAdminClient().auth.admin.listUsers({ perPage: 500 });
    for (const u of auth?.users ?? []) emails.set(u.id, u.email ?? '');
  } catch {
    // Daftar tetap tampil tanpa email.
  }
  return <AdminUsers me={current.profile.id} users={data.map((u) => ({ ...u, email: emails.get(u.id) ?? '' }))} />;
}

export default function AdminAccountsPage() {
  return (
    <Suspense fallback={<p role="status">Memuat akun...</p>}>
      <Loader />
    </Suspense>
  );
}