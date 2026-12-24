import { Suspense, type ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/auth';
import { AppShell } from '@/components/layout/AppShell';

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  const current = await getCurrentProfile();

  if (!current) {
    redirect('/login');
  }

  if (!current.profile.is_active) {
    redirect('/login?inactive=1');
  }

  return (
    <AppShell profile={current.profile} userEmail={current.user.email ?? ''}>
      {children}
    </AppShell>
  );
}

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F7F6F2]">
          <p className="text-sm text-[#57534E]">Memuat aplikasi...</p>
        </div>
      }
    >
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}
