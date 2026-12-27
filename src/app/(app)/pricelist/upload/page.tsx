import { Suspense } from 'react';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import {
  PricelistUploadClient,
  type SavedMaterialEntry,
} from '@/components/pricelist/PricelistUploadClient';
import type { Store } from '@/lib/types';

async function PricelistUploadLoader() {
  const current = await getCurrentProfile();
  if (!current) return null;

  const supabase = await createClient();
  const [storesRes, entriesRes] = await Promise.all([
    supabase
      .from('stores')
      .select('id, owner_id, name, location, contact, created_at')
      .eq('owner_id', current.profile.id)
      .order('name', { ascending: true }),
    supabase
      .from('price_entries')
      .select(
        'id, store_id, raw_product_name, price, unit, is_price_anomaly, anomaly_note, recorded_at, stores(name)'
      )
      .eq('created_by', current.profile.id)
      .order('recorded_at', { ascending: false })
      .limit(300),
  ]);

  const stores = (storesRes.data ?? []) as Store[];
  const entries: SavedMaterialEntry[] = (entriesRes.data ?? []).map((row) => {
    const storeRel = Array.isArray(row.stores) ? row.stores[0] : row.stores;
    return {
      id: row.id,
      store_id: row.store_id,
      store_name: storeRel?.name ?? 'Supplier',
      raw_product_name: row.raw_product_name,
      price: Number(row.price ?? 0),
      unit: row.unit || 'pcs',
      is_price_anomaly: Boolean(row.is_price_anomaly),
      anomaly_note: row.anomaly_note,
      recorded_at: row.recorded_at,
    };
  });

  return (
    <PricelistUploadClient
      initialStores={stores}
      initialEntries={entries}
    />
  );
}

export default function PricelistUploadPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4" role="status" aria-live="polite">
          <p className="eyebrow text-muted">
            Memuat daftar harga bahan baku dan supplier...
          </p>
          <div className="h-56 animate-pulse rounded-[6px] border border-border bg-surface" />
        </div>
      }
    >
      <PricelistUploadLoader />
    </Suspense>
  );
}
