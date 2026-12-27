import { Suspense } from 'react';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { MasterDataClient } from '@/components/master/MasterDataClient';
import type { Product } from '@/lib/types';

async function MasterDataLoader() {
  const current = await getCurrentProfile();
  if (!current) return null;

  const supabase = await createClient();
  const { data: productsData, error } = await supabase
    .from('products')
    .select('id, owner_id, name, aliases, unit, stock, default_price, created_at')
    .eq('owner_id', current.profile.id)
    .order('name', { ascending: true });

  const migrationPending = error?.code === '42703';
  const products: Product[] = migrationPending
    ? []
    : ((productsData ?? []) as Product[]).map((p) => ({
        ...p,
        stock: Number(p.stock ?? 0),
        default_price: p.default_price !== null ? Number(p.default_price) : null,
      }));

  return (
    <MasterDataClient
      initialProducts={products}
      migrationPending={migrationPending}
    />
  );
}

export default function MasterDataPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4" role="status" aria-live="polite">
          <p className="eyebrow text-muted">Memuat stok dan daftar produk jual...</p>
          <div className="h-64 animate-pulse rounded-[6px] border border-border bg-surface" />
        </div>
      }
    >
      <MasterDataLoader />
    </Suspense>
  );
}
