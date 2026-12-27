import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  AdminMasterClient,
  type AdminUserRow,
  type AdminProductRow,
  type AdminSalesRow,
  type AdminMaterialPriceRow,
} from '@/components/admin/AdminMasterClient';

async function AdminMasterLoader() {
  const current = await getCurrentProfile();
  if (!current || !current.profile.is_active || current.profile.role !== 'admin') {
    redirect('/');
  }

  const supabase = await createClient();
  let emailById = new Map<string, string>();
  try {
    const adminClient = createAdminClient();
    const { data: authUsersData } = await adminClient.auth.admin.listUsers({
      perPage: 500,
    });
    emailById = new Map(
      (authUsersData?.users ?? []).map((u) => [u.id, u.email ?? ''])
    );
  } catch {
    // Tetap lanjut jika daftar email tidak dapat dimuat
  }

  const [profilesRes, productsRes, salesRes, pricesRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, shop_name, role, is_active, created_at')
      .order('created_at', { ascending: false }),
    supabase
      .from('products')
      .select('id, owner_id, name, aliases, unit, stock, default_price, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('income_logs')
      .select('id, date, total_amount, created_by, created_at')
      .order('date', { ascending: false })
      .limit(100),
    supabase
      .from('price_entries')
      .select('id, raw_product_name, price, unit, created_by, recorded_at, stores(name)')
      .order('recorded_at', { ascending: false })
      .limit(100),
  ]);

  let migrationPending = false;

  let rawProfiles = profilesRes.data as Array<{
    id: string;
    full_name: string | null;
    shop_name?: string | null;
    role: 'user' | 'admin';
    is_active: boolean;
    created_at: string;
  }> | null;

  if (profilesRes.error?.code === '42703') {
    migrationPending = true;
    const legacyProfiles = await supabase
      .from('profiles')
      .select('id, full_name, role, is_active, created_at')
      .order('created_at', { ascending: false });
    rawProfiles = (legacyProfiles.data ?? []).map((p) => ({
      ...p,
      role: p.role as 'user' | 'admin',
      shop_name: null,
    }));
  }

  let rawProducts = productsRes.data as Array<{
    id: string;
    owner_id?: string | null;
    name: string;
    aliases: string[] | null;
    unit: string;
    stock?: number | null;
    default_price: number | null;
    created_at: string;
  }> | null;

  if (productsRes.error?.code === '42703') {
    migrationPending = true;
    const legacyProducts = await supabase
      .from('products')
      .select('id, name, aliases, unit, default_price, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    rawProducts = (legacyProducts.data ?? []).map((p) => ({
      ...p,
      owner_id: null,
      stock: 0,
    }));
  }

  const users: AdminUserRow[] = (rawProfiles ?? []).map((u) => ({
    id: u.id,
    full_name: u.full_name,
    shop_name: u.shop_name ?? null,
    email: emailById.get(u.id) ?? '',
    role: u.role,
    is_active: u.is_active,
    created_at: u.created_at,
  }));

  const ownerInfoMap = new Map<
    string,
    { shop: string; owner: string; email: string }
  >();
  for (const u of users) {
    const owner = u.full_name?.trim() || u.email || 'Pengguna';
    const shop = u.shop_name?.trim() || `Toko ${owner}`;
    ownerInfoMap.set(u.id, { shop, owner, email: u.email });
  }

  const products: AdminProductRow[] = (rawProducts ?? []).map((p) => {
    const info = p.owner_id ? ownerInfoMap.get(p.owner_id) : undefined;
    return {
      id: p.id,
      owner_id: p.owner_id ?? null,
      shop_label: info ? info.shop : 'Belum terhubung ke pemilik',
      owner_name: info ? info.owner : '-',
      owner_email: info ? info.email : '',
      name: p.name,
      aliases: Array.isArray(p.aliases) ? p.aliases : [],
      unit: p.unit,
      stock: Number(p.stock ?? 0),
      default_price: p.default_price !== null ? Number(p.default_price) : null,
    };
  });

  const sales: AdminSalesRow[] = (salesRes.data ?? []).map((s) => {
    const info = ownerInfoMap.get(s.created_by);
    return {
      id: s.id,
      owner_id: s.created_by,
      date: s.date,
      total_amount: Number(s.total_amount ?? 0),
      shop_label: info ? info.shop : 'Akun tidak ditemukan',
      owner_name: info ? info.owner : s.created_by.slice(0, 8),
      owner_email: info ? info.email : '',
      created_at: s.created_at,
    };
  });

  const materialPrices: AdminMaterialPriceRow[] = (pricesRes.data ?? []).map((pe) => {
    const storeRel = Array.isArray(pe.stores) ? pe.stores[0] : pe.stores;
    const info = ownerInfoMap.get(pe.created_by);
    return {
      id: pe.id,
      owner_id: pe.created_by,
      raw_product_name: pe.raw_product_name,
      price: Number(pe.price ?? 0),
      unit: pe.unit ?? 'pcs',
      supplier_name: storeRel?.name ?? 'Supplier',
      shop_label: info ? info.shop : 'Akun tidak ditemukan',
      owner_name: info ? info.owner : pe.created_by.slice(0, 8),
      owner_email: info ? info.email : '',
      recorded_at: pe.recorded_at,
    };
  });

  return (
    <AdminMasterClient
      currentAdminId={current.profile.id}
      migrationPending={migrationPending}
      initialUsers={users}
      initialProducts={products}
      initialSales={sales}
      initialMaterialPrices={materialPrices}
    />
  );
}

export default function AdminMasterPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4" role="status" aria-live="polite">
          <p className="eyebrow text-muted">Memuat data toko dan pengguna...</p>
          <div className="h-64 animate-pulse rounded-[6px] border border-border bg-surface" />
        </div>
      }
    >
      <AdminMasterLoader />
    </Suspense>
  );
}
