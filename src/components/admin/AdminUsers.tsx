'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';

export interface AdminUserRow {
  id: string;
  full_name: string | null;
  shop_name: string | null;
  email: string;
  role: string;
  is_active: boolean;
  created_at?: string | null;
}

interface AdminUsersProps {
  users: AdminUserRow[];
  me: string;
}

export function AdminUsers({ users, me }: AdminUsersProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'user'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.is_active).length;
    const inactive = total - active;
    const admins = users.filter((u) => u.role === 'admin').length;
    return { total, active, inactive, admins };
  }, [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.is_active) return false;
      if (statusFilter === 'inactive' && u.is_active) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.full_name ?? '').toLowerCase().includes(q) ||
        (u.shop_name ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, query, roleFilter, statusFilter]);

  async function updateUser(id: string, body: Record<string, unknown>, label: string) {
    if (id === me) {
      setError('Demi keamanan, Anda tidak dapat mengubah status atau peran akun sendiri.');
      return;
    }
    if (body.role === 'user' && stats.admins <= 1) {
      setError('Minimal harus ada 1 akun admin aktif di sistem.');
      return;
    }
    if (!window.confirm(`Konfirmasi: ${label}?`)) return;

    setBusyId(id);
    setError('');
    setNotice('');

    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? 'Gagal menyimpan perubahan akun.');
        return;
      }

      setNotice(`Perubahan tersimpan: ${label}.`);
      router.refresh();
    } catch {
      setError('Koneksi gagal saat memperbarui akun.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total akun" value={String(stats.total)} />
        <StatCard label="Akun aktif" value={String(stats.active)} tone="accent" />
        <StatCard label="Nonaktif" value={String(stats.inactive)} tone={stats.inactive > 0 ? 'warning' : 'default'} />
        <StatCard label="Admin sistem" value={String(stats.admins)} />
      </div>

      <Card
        eyebrow="Admin"
        title="Kelola Akun"
        description="Isolasi data aktif: admin tidak dapat melihat produk, supplier, penjualan, kas, atau isi chat toko."
      >
        <div className="mb-4 flex flex-wrap gap-2.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama toko, nama, atau email..."
            aria-label="Cari akun"
            className="min-w-[220px] flex-1 rounded-[6px] border border-border bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | 'admin' | 'user')}
            aria-label="Filter peran"
            className="rounded-[6px] border border-border bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="all">Semua peran</option>
            <option value="admin">Admin</option>
            <option value="user">Pemilik toko</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            aria-label="Filter status"
            className="rounded-[6px] border border-border bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="all">Semua status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        </div>

        {error && (
          <p role="alert" className="mb-3 rounded-[6px] border border-[#8E2F1F]/30 bg-[#8E2F1F]/10 px-3 py-2 text-sm text-[#8E2F1F]">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mb-3 rounded-[6px] border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-accent">
            {notice}
          </p>
        )}

        <ul className="divide-y divide-border">
          {filtered.map((u) => {
            const isSelf = u.id === me;
            const isBusy = busyId === u.id;
            const title = u.shop_name?.trim() || u.full_name?.trim() || 'Tanpa nama';
            const nextRole = u.role === 'admin' ? 'user' : 'admin';

            return (
              <li
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold text-ink">{title}</p>
                    <span className="rounded bg-black/5 px-2 py-0.5 text-[11px] font-medium text-muted">
                      {u.role === 'admin' ? 'Admin' : 'Pemilik Toko'}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        u.is_active
                          ? 'bg-emerald-500/15 text-emerald-800'
                          : 'bg-amber-500/15 text-amber-800'
                      }`}
                    >
                      {u.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                    {isSelf && (
                      <span className="rounded bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                        Akun Anda
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {u.email}
                    {u.created_at ? ` · Terdaftar ${new Date(u.created_at).toLocaleDateString('id-ID')}` : ''}
                  </p>
                </div>

                {!isSelf && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() =>
                        updateUser(
                          u.id,
                          { is_active: !u.is_active },
                          `${u.is_active ? 'Nonaktifkan' : 'Aktifkan'} akun ${u.email}`
                        )
                      }
                    >
                      {isBusy ? 'Menyimpan...' : u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() =>
                        updateUser(
                          u.id,
                          { role: nextRole },
                          `Ubah peran ${u.email} menjadi ${nextRole === 'admin' ? 'Admin' : 'Pemilik Toko'}`
                        )
                      }
                    >
                      {nextRole === 'admin' ? 'Jadikan admin' : 'Jadikan pemilik toko'}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {filtered.length === 0 && (
          <p className="py-4 text-sm text-muted">Tidak ada akun yang cocok dengan filter.</p>
        )}
      </Card>
    </div>
  );
}