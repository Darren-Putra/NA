import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { normalize } from '@/lib/matcher';
import { isMissingColumnError } from '@/lib/db-errors';

const CommitPricelistSchema = z.object({
  ai_log_id: z.string().uuid().nullable().optional(),
  edited_count: z.coerce.number().int().nonnegative().optional(),
  store: z.object({
    id: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(1, 'Nama supplier wajib diisi.'),
    location: z.string().trim().nullable().optional(),
    contact: z.string().trim().nullable().optional(),
  }),
  items: z
    .array(
      z.object({
        raw_product_name: z.string().trim().min(1, 'Nama bahan wajib diisi.'),
        price: z.coerce.number().nonnegative(),
        unit: z.string().trim().nullable().optional(),
        is_price_anomaly: z.boolean().default(false),
        anomaly_note: z.string().nullable().optional(),
      })
    )
    .min(1, 'Minimal harus ada satu item bahan.'),
});

export async function POST(request: Request) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) {
    return authResult;
  }
  const profile = authResult;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = CommitPricelistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data daftar harga tidak valid.' },
      { status: 400 }
    );
  }

  const { ai_log_id, edited_count, store, items } = parsed.data;
  const supabase = await createClient();

  let storeId = store.id ?? null;
  let savedStore: {
    id: string;
    name: string;
    location: string | null;
    contact: string | null;
  } | null = null;

  if (storeId) {
    const ownedRes = await supabase
      .from('stores')
      .select('id, name, location, contact')
      .eq('id', storeId)
      .eq('owner_id', profile.id)
      .maybeSingle();

    if (isMissingColumnError(ownedRes.error)) {
      const { data: legacyOwned } = await supabase
        .from('stores')
        .select('id, name, location, contact')
        .eq('id', storeId)
        .maybeSingle();
      if (legacyOwned) {
        savedStore = legacyOwned;
      } else {
        storeId = null;
      }
    } else if (ownedRes.data) {
      savedStore = ownedRes.data;
    } else {
      storeId = null;
    }
  }

  if (!storeId) {
    const normalizedStoreName = normalize(store.name);
    let existingStoresRes = await supabase
      .from('stores')
      .select('id, name, location, contact')
      .eq('owner_id', profile.id);

    const legacyStoreSchema = isMissingColumnError(existingStoresRes.error);
    if (legacyStoreSchema) {
      existingStoresRes = await supabase
        .from('stores')
        .select('id, name, location, contact');
    }

    const exactExisting = (existingStoresRes.data ?? []).find(
      (s) => normalize(s.name) === normalizedStoreName
    );

    if (exactExisting) {
      storeId = exactExisting.id;
      savedStore = exactExisting;
    } else {
      const insertPayload: Record<string, unknown> = {
        name: store.name,
        location: store.location || null,
        contact: store.contact || null,
      };
      if (!legacyStoreSchema) {
        insertPayload.owner_id = profile.id;
      }

      const { data: createdStore, error: storeError } = await supabase
        .from('stores')
        .insert(insertPayload)
        .select('id, name, location, contact')
        .single();

      if (storeError || !createdStore) {
        return NextResponse.json(
          { error: 'Gagal menyimpan data supplier baru.' },
          { status: 500 }
        );
      }

      storeId = createdStore.id;
      savedStore = createdStore;
    }
  }

  const nowIso = new Date().toISOString();
  const rows = items.map((item) => ({
    store_id: storeId,
    product_id: null,
    raw_product_name: item.raw_product_name,
    price: item.price,
    unit: item.unit || 'pcs',
    is_price_anomaly: item.is_price_anomaly,
    anomaly_note: item.anomaly_note ?? null,
    recorded_at: nowIso,
    created_by: profile.id,
    status: 'verified',
  }));

  const { data: insertedRows, error: insertError } = await supabase
    .from('price_entries')
    .insert(rows)
    .select('id, store_id, raw_product_name, price, unit, is_price_anomaly, anomaly_note, recorded_at');

  if (insertError) {
    return NextResponse.json(
      { error: 'Gagal menyimpan daftar harga bahan.' },
      { status: 500 }
    );
  }

  if (ai_log_id && typeof edited_count === 'number') {
    await supabase
      .from('ai_logs')
      .update({ items_edited: edited_count })
      .eq('id', ai_log_id);
  }

  return NextResponse.json({
    store: savedStore,
    entries: insertedRows ?? [],
    inserted: insertedRows?.length ?? rows.length,
  });
}
