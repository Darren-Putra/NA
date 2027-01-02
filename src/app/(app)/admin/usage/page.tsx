import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Card } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';

interface Row {
  pengguna: string;
  fitur: string;
  model: string;
  panggilan: number | string;
  token_masuk: number | string;
  token_keluar: number | string;
  // Field opsional jika RPC/view lama masih menyertakan cache
  cache_masuk?: number | string | null;
  cache_read_tokens?: number | string | null;
  cached_tokens?: number | string | null;
}

const angka = (n: number) => Math.max(0, Math.round(n)).toLocaleString('id-ID');

function normalizeRow(r: Row) {
  const calls = Number(r.panggilan) || 0;
  const rawInput = Number(r.token_masuk) || 0;
  const output = Number(r.token_keluar) || 0;

  // Jika backend masih mengirim nilai cache terpisah, kurangi agar tidak terhitung ganda
  const cacheTokens =
    Number(r.cache_masuk ?? r.cache_read_tokens ?? r.cached_tokens ?? 0) || 0;
  const inputOnly = Math.max(0, rawInput - cacheTokens);

  return {
    pengguna: r.pengguna,
    fitur: r.fitur,
    model: r.model,
    panggilan: calls,
    token_masuk: inputOnly,
    token_keluar: output,
  };
}

async function Loader() {
  const current = await getCurrentProfile();
  if (!current || !current.profile.is_active || current.profile.role !== 'admin') {
    redirect('/');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_token_usage', { p_days: 30 });
  if (error) {
    return <p role="alert">Gagal memuat token. Sudah menjalankan schema.sql?</p>;
  }

  const rows = ((data as Row[] | null) ?? []).map(normalizeRow);
  const totalPanggilan = rows.reduce((s, r) => s + r.panggilan, 0);
  const totalMasuk = rows.reduce((s, r) => s + r.token_masuk, 0);
  const totalKeluar = rows.reduce((s, r) => s + r.token_keluar, 0);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Panggilan AI, 30 hari" value={angka(totalPanggilan)} />
        <StatCard label="Token masuk" value={angka(totalMasuk)} />
        <StatCard label="Token keluar" value={angka(totalKeluar)} />
      </div>

      <Card eyebrow="Admin" title="Token per Toko dan Fitur">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted">
                {['Toko', 'Fitur', 'Model', 'Panggilan', 'Token masuk', 'Token keluar'].map(
                  (h) => (
                    <th key={h} className="py-2 pr-3 font-medium">
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r, i) => (
                <tr key={`${r.pengguna}-${r.fitur}-${r.model}-${i}`}>
                  <td className="py-2 pr-3">{r.pengguna}</td>
                  <td className="py-2 pr-3">{r.fitur}</td>
                  <td className="py-2 pr-3 font-mono text-xs">{r.model}</td>
                  <td className="py-2 pr-3 tabular-nums">{angka(r.panggilan)}</td>
                  <td className="py-2 pr-3 tabular-nums">{angka(r.token_masuk)}</td>
                  <td className="py-2 pr-3 tabular-nums">{angka(r.token_keluar)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && (
          <p className="mt-3 text-sm text-muted">Belum ada pemakaian tercatat.</p>
        )}
      </Card>
    </div>
  );
}

export default function TokenUsagePage() {
  return (
    <Suspense fallback={<p role="status">Memuat pemakaian token...</p>}>
      <Loader />
    </Suspense>
  );
}