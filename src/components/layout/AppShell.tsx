'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  ReceiptText,
  Truck,
  Activity,
  Users,
  LogOut,
  Menu,
  X,
  BookOpenCheck,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/lib/types';

interface AppShellProps {
  profile: Profile;
  userEmail: string;
  children: ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  highlight?: boolean;
}

const SHOP_NAV: NavItem[] = [
  { href: '/', label: 'Dasbor Toko', icon: LayoutDashboard },
  { href: '/agent', label: 'Asisten Restock', icon: Sparkles, highlight: true },
  { href: '/master', label: 'Stok & Produk Jual', icon: Package },
  { href: '/income/scan', label: 'Buku Penjualan', icon: ReceiptText },
  { href: '/pricelist/upload', label: 'Bahan & Supplier', icon: Truck },
  { href: '/toko', label: 'Data Toko', icon: Package },
];

const ADMIN_NAV: NavItem[] = [
  { href: '/admin/ai-logs', label: 'Log & Pengaturan', icon: Activity },
  { href: '/admin/master', label: 'Kelola Toko & Data', icon: Users },
];

export function AppShell({ profile, userEmail, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      setLoggingOut(false);
      router.push('/login');
      router.refresh();
    }
  }

  function isActive(href: string) {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const displayName = profile.full_name?.trim() || userEmail || 'Pemilik Toko';
  const shopTitle = profile.shop_name?.trim() || `Toko ${displayName}`;
  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#12231D] text-[#D9DED3]">
      <div>
        <div className="border-b border-white/10 px-5 py-5">
          <Link
            href="/"
            onClick={() => setDrawerOpen(false)}
            className="flex items-center gap-3"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] bg-[#F4EFE4] text-[#12231D]">
              <BookOpenCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="font-display block truncate text-[18px] leading-tight font-semibold text-[#F4EFE4]">
                KasNiaga
              </span>
              <span className="eyebrow block text-[#8FA093]">Ops · Buku Toko</span>
            </span>
          </Link>
        </div>

        <div className="border-b border-white/10 px-5 py-4">
          <p className="eyebrow text-[#8FA093]">Toko aktif</p>
          <p className="mt-1 truncate text-sm font-semibold text-[#F4EFE4]">
            {shopTitle}
          </p>
          <p className="mt-0.5 truncate text-xs text-[#8FA093]">{todayLabel}</p>
        </div>

        <nav aria-label="Navigasi utama" className="space-y-6 px-3 py-5">
          <div>
            <p className="eyebrow mb-2 px-3 text-[#8FA093]">Operasional</p>
            <ul className="space-y-0.5">
              {SHOP_NAV.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex min-h-11 items-center gap-3 rounded-[4px] px-3 text-sm transition-colors ${
                        active
                          ? 'bg-[#F4EFE4] font-semibold text-[#12231D]'
                          : 'font-medium text-[#C9D2C6] hover:bg-surface/[0.06] hover:text-[#F4EFE4]'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[#1E4D3B]' : 'text-[#8FA093] group-hover:text-[#F4EFE4]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.highlight && !active && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#D9A441]" aria-hidden="true" />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {profile.role === 'admin' && (
            <div>
              <p className="eyebrow mb-2 px-3 text-[#8FA093]">Administrasi</p>
              <ul className="space-y-0.5">
                {ADMIN_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setDrawerOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={`group flex min-h-11 items-center gap-3 rounded-[4px] px-3 text-sm transition-colors ${
                          active
                            ? 'bg-[#F4EFE4] font-semibold text-[#12231D]'
                            : 'font-medium text-[#C9D2C6] hover:bg-surface/[0.06] hover:text-[#F4EFE4]'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-[#1E4D3B]' : 'text-[#8FA093] group-hover:text-[#F4EFE4]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </nav>
      </div>

      <div className="border-t border-white/10 p-4">
        <div className="mb-3 flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-surface/[0.06] font-mono text-xs font-medium text-[#F4EFE4]">
            {(profile.full_name?.trim() || userEmail || 'P').slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[#F4EFE4]">
              {displayName}
            </p>
            <p className="truncate text-[11px] text-[#8FA093]">
              {profile.role === 'admin' ? 'Admin' : 'Pemilik Toko'} · {userEmail}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-[4px] border border-white/15 bg-transparent px-3 text-[13px] font-medium text-[#C9D2C6] transition-colors hover:bg-surface/[0.06] hover:text-[#F4EFE4] disabled:opacity-50"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{loggingOut ? 'Keluar...' : 'Keluar dari toko'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-canvas md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:block md:w-[264px]">
        {sidebarContent}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-[#12231D] px-4 py-2.5 text-[#F4EFE4] md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] bg-[#F4EFE4] text-[#12231D]">
            <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="font-display block truncate text-[15px] leading-tight font-semibold">
              KasNiaga
            </span>
            <span className="block truncate text-[11px] text-[#8FA093]">{shopTitle}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Buka menu navigasi"
          aria-expanded={drawerOpen}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[4px] border border-white/20 px-3 text-sm font-medium text-[#F4EFE4] hover:bg-surface/[0.06]"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
          <span>Menu</span>
        </button>
      </header>

      {/* Mobile drawer */}
      <div
        className={`fixed inset-0 z-50 flex md:hidden ${drawerOpen ? '' : 'pointer-events-none'}`}
        role="dialog"
        aria-modal="true"
        aria-label="Menu navigasi"
        aria-hidden={!drawerOpen}
        inert={!drawerOpen}
      >
        <div
          className={`drawer-backdrop fixed inset-0 bg-black/50 transition-opacity duration-200 ease-out ${
            drawerOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setDrawerOpen(false)}
        />
        <div
          className={`relative z-10 flex w-[280px] max-w-[85vw] flex-col bg-[#12231D] shadow-2xl transition-transform duration-200 ease-out ${
            drawerOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Tutup menu navigasi"
            className="absolute top-4 right-3 z-10 flex h-10 w-10 items-center justify-center rounded-[4px] text-[#C9D2C6] hover:bg-surface/10 hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          {sidebarContent}
        </div>
      </div>

      {/* Main content */}
      <main className="flex-1 md:pl-[264px]">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8 lg:px-10">
          {children}
        </div>
      </main>
    </div>
  );
}
