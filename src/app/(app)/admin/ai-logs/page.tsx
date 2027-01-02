import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { getAiSettings } from '@/lib/ai-settings';
import {
  AdminAiLogsClient,
  type AdminAiLogRow,
} from '@/components/admin/AdminAiLogsClient';

async function AdminAiLogsLoader() {
  const current = await getCurrentProfile();
  if (!current || !current.profile.is_active || current.profile.role !== 'admin') {
    redirect('/');
  }

  const supabase = await createClient();
  const [settings, logsRes] = await Promise.all([
    getAiSettings(supabase),
    supabase
      .from('ai_logs')
      .select(
        'id, created_at, endpoint, status, items_extracted, items_edited, latency_ms, error_message, profiles(full_name, shop_name)'
      )
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  let logsData = logsRes.data as Array<{
    id: string;
    created_at: string;
    endpoint: string;
    status: string;
    items_extracted: number;
    items_edited: number;
    latency_ms: number;
    error_message: string | null;
    profiles:
      | { full_name?: string | null; shop_name?: string | null }
      | Array<{ full_name?: string | null; shop_name?: string | null }>
      | null;
  }> | null;

  if (logsRes.error?.code === '42703') {
    const legacyLogs = await supabase
      .from('ai_logs')
      .select(
        'id, created_at, endpoint, status, items_extracted, items_edited, latency_ms, error_message, profiles(full_name)'
      )
      .order('created_at', { ascending: false })
      .limit(100);
    logsData = legacyLogs.data as typeof logsData;
  }

  const logs: AdminAiLogRow[] = (logsData ?? []).map((row) => {
    const profileRel = Array.isArray(row.profiles)
      ? row.profiles[0]
      : row.profiles;
    const ownerName = profileRel?.full_name || 'Pengguna';
    const shopName =
      profileRel && 'shop_name' in profileRel && profileRel.shop_name
        ? String(profileRel.shop_name)
        : null;

    return {
      id: row.id,
      created_at: row.created_at,
      user_name: shopName ? `${shopName} (${ownerName})` : ownerName,
      endpoint: row.endpoint as 'extract_pricelist' | 'extract_income',
      status: row.status as 'success' | 'error',
      items_extracted: Number(row.items_extracted ?? 0),
      items_edited: Number(row.items_edited ?? 0),
      latency_ms: Number(row.latency_ms ?? 0),
      // Pesan error bisa memuat potongan data toko, jadi tidak ditampilkan.
      error_message: row.error_message ? 'Gagal diproses' : null,
    };
  });

  return <AdminAiLogsClient logs={logs} initialSettings={settings} />;
}

export default function AdminAiLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4" role="status" aria-live="polite">
          <p className="eyebrow text-muted">Memuat log aktivitas sistem...</p>
          <div className="h-64 animate-pulse rounded-[6px] border border-border bg-surface" />
        </div>
      }
    >
      <AdminAiLogsLoader />
    </Suspense>
  );
}