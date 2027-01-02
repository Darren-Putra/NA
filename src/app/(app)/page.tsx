import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { loadCash, summarize, today } from '@/lib/cashflow';
import { CashPanel } from '@/components/cash/CashPanel';
import { StatCard } from '@/components/ui/StatCard';
import { Card } from '@/components/ui/Card';
import { formatRupiah } from '@/lib/format';

async function Dashboard() {
  await connection();
  const current = await getCurrentProfile();
  if (!current) return null;
  const db = await createClient();
  let s, rows;
  try {
    [s, rows] = await Promise.all([summarize(db, current.profile.id), loadCash(db, current.profile.id)]);
  } catch (err) {
    return <p role="alert">{(err as Error).message}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[32px] font-semibold text-ink">{current.profile.shop_name || 'Dasbor Toko'}</h1>
        <div className="flex gap-4 text-sm font-semibold text-accent underline">
          <Link href="/income/scan">Catat penjualan</Link>
          <Link href="/toko">Data toko</Link>
          <Link href="/agent">Tanya asisten</Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Saldo awal bulan" value={formatRupiah(s.saldo_awal_bulan)} />
        <StatCard label="Kas masuk bulan ini" value={formatRupiah(s.kas_masuk)} tone="accent" />
        <StatCard label="Kas keluar bulan ini" value={formatRupiah(s.kas_keluar)} />
        <StatCard label="Arus kas bersih" value={formatRupiah(s.arus_kas_bersih)} tone={s.arus_kas_bersih < 0 ? 'warning' : 'default'} />
        <StatCard label="Saldo kas sekarang" value={formatRupiah(s.saldo_tercatat)} hint="Saldo awal + masuk - keluar" />
        <StatCard
          label="Perkiraan laba kotor"
          value={formatRupiah(s.laba_kotor_perkiraan)}
          hint={`Omzet - modal barang terjual. Tanpa data modal: ${formatRupiah(s.penjualan_tanpa_modal)}`}
        />
        <StatCard
          label="Perkiraan laba bersih"
          value={formatRupiah(s.laba_bersih_perkiraan)}
          hint={`Sudah dikurangi biaya dan barang rusak/hilang ${formatRupiah(s.kerugian_barang)}`}
        />
        <StatCard label="Nilai stok (modal)" value={formatRupiah(s.nilai_stok)} hint="Uang yang masih berbentuk barang" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card eyebrow="Produk" title="Margin Terendah">
          {s.margin_produk.slice(0, 5).map((p) => (
            <p key={p.nama} className="flex justify-between py-1 text-sm">
              <span>{p.nama}</span>
              <strong>{p.margin_persen}%</strong>
            </p>
          ))}
        </Card>
        <Card eyebrow="Stok" title="Perlu Dibeli">
          {s.stok_menipis.length === 0 && <p className="text-sm text-muted">Stok masih aman.</p>}
          {s.stok_menipis.slice(0, 5).map((t) => (
            <p key={t} className="py-1 text-sm">
              {t}
            </p>
          ))}
        </Card>
      </div>

      <CashPanel rows={rows.slice(0, 30)} products={s.produk} date={today()} />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p role="status">Memuat dasbor...</p>}>
      <Dashboard />
    </Suspense>
  );
}