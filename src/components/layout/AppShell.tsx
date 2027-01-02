'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  Store,
  ReceiptText,
  Truck,
  Activity,
  SlidersHorizontal,
  Coins,
  Users,
  LogOut,
  Menu,
  X,
  BookOpenCheck,
  Sparkles,
  ChevronRight,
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
  { href: '/toko', label: 'Data Toko', icon: Store },
];

const ADMIN_NAV: NavItem[] = [
  { href: '/admin', label: 'Ringkasan Admin', icon: LayoutDashboard },
  { href: '/admin/settings', label: 'Pengaturan Aplikasi', icon: SlidersHorizontal },
  { href: '/admin/ai-logs', label: 'Log & Pengaturan', icon: Activity },
  { href: '/admin/usage', label: 'Token AI', icon: Coins },
  { href: '/admin/master', label: 'Kelola Akun', icon: Users },
];

export function AppShell({ profile, userEmail, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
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
    if (href === '/' || href === '/admin') return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const displayName = profile.full_name?.trim() || userEmail || 'Pemilik Toko';
  const shopTitle = profile.shop_name?.trim() || `Toko ${displayName}`;
  const avatarInitial = (profile.full_name?.trim() || userEmail || 'P')
    .slice(0, 1)
    .toUpperCase();
  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  const renderNavGroup = (title: string, items: NavItem[]) => (
    <div>
      <p className="eyebrow mb-2 px-3 text-[11px] tracking-wider text-[#8FA093]/90 uppercase">
        {title}
      </p>
      <ul className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex min-h-10 items-center gap-3 rounded-[6px] px-3 py-2 text-sm transition-all focus-visible:ring-2 focus-visible:ring-[#D9A441] focus-visible:outline-none ${
                  active
                    ? 'bg-[#F4EFE4] font-semibold text-[#12231D] shadow-sm'
                    : 'font-medium text-[#C9D2C6] hover:bg-white/[0.07] hover:text-[#F4EFE4]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    active
                      ? 'text-[#1E4D3B]'
                      : 'text-[#8FA093] group-hover:text-[#F4EFE4]'
                  }`}
                  aria-hidden="true"
                />
                <span className="flex-1 truncate">{item.label}</span>
                {item.highlight && !active && (
                  <span
                    className="rounded bg-[#D9A441]/20 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#E8BE6B]"
                    aria-hidden="true"
                  >
                    AI
                  </span>
                )}
                {active && (
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 text-[#1E4D3B]/70"
                    aria-hidden="true"
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <div className="flex h-dvh max-h-dvh flex-col overflow-hidden bg-[#12231D] text-[#D9DED3]">
      {/* Brand header */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-4">
        <Link
          href="/"
          onClick={() => setDrawerOpen(false)}
          className="flex min-w-0 items-center gap-3 rounded-[6px] focus-visible:ring-2 focus-visible:ring-[#D9A441] focus-visible:outline-none"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#F4EFE4] text-[#12231D] shadow-sm">
            <BookOpenCheck className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="font-display block truncate text-[17px] leading-tight font-semibold text-[#F4EFE4]">
              KasNiaga
            </span>
            <span className="block truncate text-[11px] text-[#8FA093]">
              Ops · Buku Toko
            </span>
          </span>
        </Link>

        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Tutup menu navigasi"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-[#C9D2C6] transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#D9A441] focus-visible:outline-none"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Active store summary */}
      <div className="shrink-0 border-b border-white/10 bg-black/15 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold tracking-wider text-[#8FA093] uppercase">
            Toko aktif
          </span>
          <span className="text-[10px] text-[#8FA093]">{todayLabel}</span>
        </div>
        <p className="mt-1 truncate text-sm font-semibold text-[#F4EFE4]">
          {shopTitle}
        </p>
      </div>

      {/* Scrollable navigation */}
      <nav
        aria-label="Navigasi utama"
        className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4 [scrollbar-color:rgba(255,255,255,0.18)_transparent] [scrollbar-width:thin]"
      >
        {renderNavGroup('Operasional', SHOP_NAV)}

        {profile.role === 'admin' && (
          <div className="border-t border-white/10 pt-4">
            {renderNavGroup('Administrasi', ADMIN_NAV)}
          </div>
        )}
      </nav>

      {/* Pinned footer */}
      <div className="shrink-0 border-t border-white/10 bg-black/20 p-3.5">
        <div className="mb-3 flex items-center gap-2.5 rounded-[6px] bg-white/[0.04] px-2.5 py-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#1E4D3B] font-mono text-xs font-semibold text-[#F4EFE4]">
            {avatarInitial}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[#F4EFE4]">
              {displayName}
            </p>
            <p className="truncate text-[11px] text-[#8FA093]">
              {profile.role === 'admin' ? 'Admin' : 'Pemilik Toko'}
            </p>
            <p className="truncate text-[10px] text-[#8FA093]/80" title={userEmail}>
              {userEmail}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="flex min-h-9 w-full items-center justify-center gap-2 rounded-[6px] border border-white/15 bg-transparent px-3 text-xs font-medium text-[#C9D2C6] transition-colors hover:border-white/25 hover:bg-white/[0.07] hover:text-[#F4EFE4] focus-visible:ring-2 focus-visible:ring-[#D9A441] focus-visible:outline-none disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{loggingOut ? 'Keluar...' : 'Keluar dari toko'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-canvas md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:block md:w-[264px] md:border-r md:border-white/10">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-[#12231D] px-4 py-2.5 text-[#F4EFE4] md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-[#F4EFE4] text-[#12231D]">
            <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="font-display block truncate text-[15px] leading-tight font-semibold">
              KasNiaga
            </span>
            <span className="block truncate text-[11px] text-[#8FA093]">
              {shopTitle}
            </span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Buka menu navigasi"
          aria-expanded={drawerOpen}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-[6px] border border-white/20 px-3 text-sm font-medium text-[#F4EFE4] transition-colors hover:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-[#D9A441] focus-visible:outline-none"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
          <span>Menu</span>
        </button>
      </header>

      {/* Mobile drawer */}
      <div
        className={`fixed inset-0 z-50 flex md:hidden ${
          drawerOpen ? '' : 'pointer-events-none'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Menu navigasi"
        aria-hidden={!drawerOpen}
        inert={!drawerOpen}
      >
        <div
          className={`fixed inset-0 bg-black/55 backdrop-blur-[1px] transition-opacity duration-200 ease-out ${
            drawerOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setDrawerOpen(false)}
        />
        <div
          className={`relative z-10 flex w-[280px] max-w-[85vw] flex-col bg-[#12231D] shadow-2xl transition-transform duration-200 ease-out ${
            drawerOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarContent(true)}
        </div>
      </div>

      {/* Main content */}
      <main className="min-w-0 flex-1 md:pl-[264px]">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8 lg:px-10">
          {children}
        </div>
      </main>
    </div>
  );
}