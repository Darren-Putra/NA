'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { AppSettings } from '@/lib/app-settings';

const TOGGLES = [
  ['registration_open', 'Pendaftaran dibuka', 'Jika mati, akun baru tidak bisa dibuat.'],
  ['agent_enabled', 'Asisten AI aktif', 'Matikan saat gangguan atau untuk menghemat token.'],
  ['market_price_enabled', 'Cek harga pasar', 'Pencarian berita harga lewat internet.'],
] as const;
const NUMBERS = [
  ['daily_message_limit', 'Batas pesan per pengguna per hari', 1, 1000],
  ['max_agent_steps', 'Maksimal putaran agen per pesan', 2, 12],
] as const;

export function SettingsForm({ initial }: { initial: AppSettings }) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch('/api/admin/settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
    }).catch(() => null);
    setInfo(res?.ok ? 'Pengaturan disimpan.' : ((await res?.json().catch(() => null))?.error ?? 'Gagal menyimpan.'));
    if (res?.ok) router.refresh();
    setBusy(false);
  }

  return (
    <Card eyebrow="Admin" title="Pengaturan Aplikasi" description="Berlaku untuk semua toko.">
      <form onSubmit={save} className="space-y-4 text-sm">
        {TOGGLES.map(([key, label, hint]) => (
          <label key={key} className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.checked })} />
            <span><strong className="block">{label}</strong><span className="text-muted">{hint}</span></span>
          </label>
        ))}
        {NUMBERS.map(([key, label, min, max]) => (
          <label key={key} className="block">
            <strong className="mb-1 block">{label}</strong>
            <input type="number" min={min} max={max} required value={form[key]}
              className="min-h-11 w-40 rounded-[4px] border border-border-strong bg-surface px-3"
              onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} />
          </label>
        ))}
        <label className="block">
          <strong className="mb-1 block">Pengumuman untuk pengguna (kosongkan jika tidak ada)</strong>
          <textarea maxLength={200} rows={2} value={form.announcement}
            className="w-full rounded-[4px] border border-border-strong bg-surface p-3"
            onChange={(e) => setForm({ ...form, announcement: e.target.value })} />
        </label>
        <Button type="submit" loading={busy}>Simpan pengaturan</Button>
        {info && <p role="status" className="text-muted">{info}</p>}
      </form>
    </Card>
  );
}