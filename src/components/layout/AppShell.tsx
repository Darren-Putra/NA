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
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/Badge';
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
}

const SHOP_NAV: NavItem[] = [
  { href: '/', label: 'Dasbor Toko', icon: LayoutDashboard },
  { href: '/agent', label: 'Asisten Restock', icon: Activity },
  { href: '/master', label: 'Stok & Produk Jual', icon: Package },
  { href: '/income/scan', label: 'Buku Penjualan', icon: ReceiptText },
  { href: '/pricelist/upload', label: 'Bahan & Supplier', icon: Truck },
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

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center gap-3 border-b border-[#EFECE6] px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white">
            <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#1C1917]">{shopTitle}</p>
            <p className="truncate text-xs text-[#57534E]">KasNiaga Ops</p>
          </div>
        </div>

        <nav aria-label="Navigasi utama" className="space-y-6 px-3 py-4">
          <div>
            <p className="mb-2 px-2.5 text-xs font-semibold text-[#57534E]">
              Operasional Toko
            </p>
            <ul className="space-y-1">
              {SHOP_NAV.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors ${
                        active
                          ? 'bg-[#CCFBF1] font-semibold text-[#115E59] ring-1 ring-[#99F6E4]'
                          : 'font-medium text-[#44403C] hover:bg-[#F2F0EA] hover:text-[#1C1917]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {profile.role === 'admin' && (
            <div>
              <p className="mb-2 px-2.5 text-xs font-semibold text-[#57534E]">
                Administrasi Sistem
              </p>
              <ul className="space-y-1">
                {ADMIN_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setDrawerOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors ${
                          active
                            ? 'bg-[#CCFBF1] font-semibold text-[#115E59] ring-1 ring-[#99F6E4]'
                            : 'font-medium text-[#44403C] hover:bg-[#F2F0EA] hover:text-[#1C1917]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </nav>
      </div>

      <div className="border-t border-[#EFECE6] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#1C1917]">
              {displayName}
            </p>
            <p className="truncate text-xs text-[#57534E]">{userEmail}</p>
          </div>
          <Badge variant={profile.role === 'admin' ? 'blue' : 'gray'}>
            {profile.role === 'admin' ? 'Admin' : 'Pemilik'}
          </Badge>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#D6D3CC] bg-white px-3 text-sm font-medium text-[#44403C] hover:bg-[#F5F3EE] hover:text-[#1C1917] active:bg-[#ECE8E0] disabled:opacity-50"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{loggingOut ? 'Keluar...' : 'Keluar'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#F7F6F2] md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:block md:w-64 md:border-r md:border-[#E5E2DC] md:bg-white">
        {sidebarContent}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E5E2DC] bg-white px-4 py-2.5 md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white">
            <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="truncate text-sm font-bold text-[#1C1917]">
            {shopTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Buka menu navigasi"
          aria-expanded={drawerOpen}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-[#E5E2DC] px-3 text-sm font-medium text-[#1C1917] hover:bg-[#F5F3EE] active:bg-[#ECE8E0]"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
          <span>Menu</span>
        </button>
      </header>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white pt-2 shadow-xl">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Tutup menu navigasi"
              className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-lg text-[#57534E] hover:bg-[#F5F3EE]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 md:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
}
