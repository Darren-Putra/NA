import { getSettings } from '@/lib/app-settings';
import { createClient } from '@/lib/supabase/server';
import { Suspense, type ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentProfile } from '@/lib/auth';
import { AppShell } from '@/components/layout/AppShell';

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  await connection(); // tunda ke waktu request, jangan di-prerender
  const current = await getCurrentProfile();

  if (!current) {
    redirect('/login');
  }

  if (!current.profile.is_active) {
    redirect('/login?inactive=1');
  }

  const { announcement } = await getSettings(await createClient());

  return (
    <AppShell profile={current.profile} userEmail={current.user.email ?? ''}>
      {announcement && (
        <p role="status" className="mb-4 rounded-[4px] border border-[#DCC48D] bg-[#F5E9CF] p-3 text-sm text-[#7A5A1A]">{announcement}</p>
      )}
      {children}
    </AppShell>
  );
}

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas">
          <p className="eyebrow text-muted">Memuat aplikasi...</p>
        </div>
      }
    >
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}