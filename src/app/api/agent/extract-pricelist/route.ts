import { NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { getAiSettings } from '@/lib/ai-settings';
import { logAiCall } from '@/lib/ai-log';
import { GeminiApiError, generateStructured } from '@/lib/gemini';
import { matchStore, normalize } from '@/lib/matcher';
import { formatRupiah } from '@/lib/format';
import type { Store } from '@/lib/types';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 8 * 1024 * 1024;

const PricelistExtractSchema = z.object({
  store_name: z.string().catch(''),
  location: z.string().catch(''),
  contact: z.string().catch(''),
  items: z
    .array(
      z.object({
        product_name: z.string().min(1),
        price: z.coerce.number().nonnegative(),
        unit: z.string().catch('pcs'),
      })
    )
    .default([]),
});

const EXTRACT_PRICELIST_SCHEMA: Record<string, unknown> = {
  type: Type.OBJECT,
  properties: {
    store_name: { type: Type.STRING, description: 'Nama supplier atau tempat belanja bahan' },
    location: { type: Type.STRING, description: 'Lokasi atau alamat supplier' },
    contact: { type: Type.STRING, description: 'Nomor telepon atau kontak supplier' },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          product_name: { type: Type.STRING, description: 'Nama bahan mentah atau kebutuhan toko' },
          price: { type: Type.NUMBER, description: 'Harga beli dalam angka Rupiah murni' },
          unit: { type: Type.STRING, description: 'Satuan beli seperti kg, pcs, dus, liter, sak' },
        },
        required: ['product_name', 'price', 'unit'],
      },
    },
  },
  required: ['store_name', 'location', 'contact', 'items'],
};

export async function POST(request: Request) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) {
    return authResult;
  }
  const profile = authResult;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'Format permintaan tidak valid.' },
      { status: 400 }
    );
  }

  const rawText = formData.get('text');
  const text = typeof rawText === 'string' ? rawText.trim() : '';
  const fileEntry = formData.get('file');
  const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

  if (!text && !file) {
    return NextResponse.json(
      { error: 'Kirim teks daftar harga atau unggah foto terlebih dahulu.' },
      { status: 400 }
    );
  }

  let imagePayload: { base64: string; mimeType: string } | undefined;
  if (file) {
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: 'Format gambar harus JPEG, PNG, atau WEBP.' },
        { status: 400 }
      );
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: 'Ukuran gambar maksimal 8 MB.' },
        { status: 400 }
      );
    }
    const arrayBuffer = await file.arrayBuffer();
    imagePayload = {
      base64: Buffer.from(arrayBuffer).toString('base64'),
      mimeType: file.type,
    };
  }

  const supabase = await createClient();
  const settings = await getAiSettings(supabase);

  const promptParts = [settings.pricelist_prompt];
  if (text) {
    promptParts.push(`\nTeks daftar harga bahan:\n${text}`);
  }
  if (imagePayload) {
    promptParts.push('\nEkstrak juga seluruh bahan dan harga beli dari foto terlampir.');
  }

  const fallbackModel = process.env.AI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const start = Date.now();

  let parsed: z.infer<typeof PricelistExtractSchema>;
  let latencyMs = 0;
  let usedModel = fallbackModel;

  try {
    const extractResult = await generateStructured({
      prompt: promptParts.join('\n'),
      schema: EXTRACT_PRICELIST_SCHEMA,
      image: imagePayload,
    });
    latencyMs = extractResult.latency_ms;
    usedModel = extractResult.model;

    const validated = PricelistExtractSchema.safeParse(extractResult.data);
    if (!validated.success) {
      const msg = 'Format data hasil pembacaan tidak sesuai daftar harga bahan.';
      await logAiCall(supabase, {
        user_id: profile.id,
        endpoint: 'extract_pricelist',
        model: usedModel,
        status: 'error',
        error_message: `${msg} ${validated.error.message}`,
        items_extracted: 0,
        latency_ms: latencyMs,
      });
      return NextResponse.json({ error: msg }, { status: 502 });
    }

    parsed = validated.data;
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : 'Gagal menghubungi layanan ekstraksi.';
    const statusCode = err instanceof GeminiApiError ? err.statusCode : 502;
    const userError =
      err instanceof GeminiApiError
        ? err.userMessage
        : 'Pembacaan daftar harga gagal. Silakan coba lagi.';
    console.error('[extract-pricelist]', errorMessage);
    await logAiCall(supabase, {
      user_id: profile.id,
      endpoint: 'extract_pricelist',
      model: usedModel,
      status: 'error',
      error_message: errorMessage,
      items_extracted: 0,
      latency_ms: Date.now() - start,
    });
    return NextResponse.json({ error: userError }, { status: statusCode });
  }

  const [storesQueryRes, { data: historyData }] = await Promise.all([
    supabase
      .from('stores')
      .select('id, name, location, contact')
      .eq('owner_id', profile.id),
    supabase
      .from('price_entries')
      .select('raw_product_name, price, unit')
      .eq('created_by', profile.id),
  ]);

  let storesData = storesQueryRes.data;
  if (storesQueryRes.error?.code === '42703') {
    const legacyStores = await supabase
      .from('stores')
      .select('id, name, location, contact');
    storesData = legacyStores.data;
  }

  const stores = (storesData ?? []) as Pick<Store, 'id' | 'name' | 'location' | 'contact'>[];
  const storeMatch = matchStore(parsed.store_name, stores, settings.fuzzy_threshold);

  // Hitung rata-rata harga beli historis per nama bahan + satuan di toko pengguna sendiri
  const sumsByMaterial = new Map<string, { total: number; count: number }>();
  for (const row of historyData ?? []) {
    const key = `${normalize(row.raw_product_name)}::${normalize(row.unit || 'pcs')}`;
    const numericPrice = Number(row.price);
    if (!row.raw_product_name || Number.isNaN(numericPrice)) continue;
    const entry = sumsByMaterial.get(key) ?? { total: 0, count: 0 };
    entry.total += numericPrice;
    entry.count += 1;
    sumsByMaterial.set(key, entry);
  }

  const enrichedItems = parsed.items.map((item) => {
    const cleanUnit = item.unit || 'pcs';
    const key = `${normalize(item.product_name)}::${normalize(cleanUnit)}`;
    const hist = sumsByMaterial.get(key);
    const avgPrice = hist && hist.count > 0 ? hist.total / hist.count : null;

    let isPriceAnomaly = false;
    let anomalyNote: string | null = null;

    if (avgPrice !== null && avgPrice > 0) {
      const diffPct = (Math.abs(item.price - avgPrice) / avgPrice) * 100;
      if (diffPct > settings.price_anomaly_percent) {
        isPriceAnomaly = true;
        const direction = item.price >= avgPrice ? 'lebih mahal' : 'lebih murah';
        anomalyNote = `${Math.round(diffPct)}% ${direction} dari riwayat belanja Anda (${formatRupiah(avgPrice)})`;
      }
    }

    return {
      raw_product_name: item.product_name,
      price: item.price,
      unit: cleanUnit,
      has_history: avgPrice !== null,
      is_price_anomaly: isPriceAnomaly,
      anomaly_note: anomalyNote,
      avg_price: avgPrice !== null ? Math.round(avgPrice) : null,
    };
  });

  const aiLogId = await logAiCall(supabase, {
    user_id: profile.id,
    endpoint: 'extract_pricelist',
    model: usedModel,
    status: 'success',
    items_extracted: enrichedItems.length,
    latency_ms: latencyMs,
  });

  return NextResponse.json({
    ai_log_id: aiLogId,
    store: {
      name: parsed.store_name,
      location: parsed.location,
      contact: parsed.contact,
      matched_store_id: storeMatch.store_id,
      matched_store_name: storeMatch.store_name,
      match_type: storeMatch.match_type,
    },
    items: enrichedItems,
  });
}
