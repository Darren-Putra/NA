import { Suspense } from 'react';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { IncomeScanClient, type ShopProductOption } from '@/components/income/IncomeScanClient';

async function IncomeScanLoader() {
  const current = await getCurrentProfile();
  if (!current) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('products')
    .select('id, name, unit, stock, default_price, aliases')
    .eq('owner_id', current.profile.id)
    .order('name', { ascending: true });

  const products: ShopProductOption[] = (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    unit: p.unit || 'pcs',
    stock: Number(p.stock ?? 0),
    default_price: p.default_price !== null ? Number(p.default_price) : null,
    aliases: Array.isArray(p.aliases) ? p.aliases : [],
  }));

  return <IncomeScanClient initialProducts={products} />;
}

export default function IncomeScanPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4" role="status" aria-live="polite">
          <p className="eyebrow text-muted">Memuat halaman buku penjualan harian...</p>
          <div className="h-56 animate-pulse rounded-[6px] border border-border bg-surface" />
        </div>
      }
    >
      <IncomeScanLoader />
    </Suspense>
  );
}
