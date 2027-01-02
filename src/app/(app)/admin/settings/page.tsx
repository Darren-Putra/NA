import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { getSettings } from '@/lib/app-settings';
import { SettingsForm } from '@/components/admin/SettingsForm';

async function Loader() {
  const current = await getCurrentProfile();
  if (!current || !current.profile.is_active || current.profile.role !== 'admin') redirect('/');
  const settings = await getSettings(await createClient());
  return <SettingsForm initial={settings} />;
}

export default function AdminSettingsPage() {
  return (
    <Suspense fallback={<p role="status">Memuat...</p>}>
      <Loader />
    </Suspense>
  );
}