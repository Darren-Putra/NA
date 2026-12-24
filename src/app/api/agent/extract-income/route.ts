import { NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { getAiSettings } from '@/lib/ai-settings';
import { logAiCall } from '@/lib/ai-log';
import { generateStructured } from '@/lib/gemini';
import { matchProduct } from '@/lib/matcher';
import type { Product } from '@/lib/types';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 8 * 1024 * 1024;

const SalesExtractSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .catch(null),
  raw_text: z.string().catch(''),
  total_amount: z.coerce.number().nonnegative().catch(0),
  items: z
    .array(
      z.object({
        raw_item_name: z.string().min(1),
        qty: z.coerce.number().nonnegative().catch(1),
        unit_price: z.coerce.number().nonnegative().catch(0),
        subtotal: z.coerce.number().nonnegative().catch(0),
      })
    )
    .default([]),
});

const EXTRACT_SALES_SCHEMA: Record<string, unknown> = {
  type: Type.OBJECT,
  properties: {
    date: {
      type: Type.STRING,
      nullable: true,
      description: 'Tanggal penjualan dalam format YYYY-MM-DD atau null jika tidak terbaca',
    },
    raw_text: {
      type: Type.STRING,
      description: 'Transkripsi teks mentah dari foto buku catatan penjualan harian',
    },
    total_amount: {
      type: Type.NUMBER,
      description: 'Total penjualan dalam angka Rupiah murni',
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          raw_item_name: { type: Type.STRING, description: 'Nama produk yang terjual sesuai tulisan' },
          qty: { type: Type.NUMBER, description: 'Jumlah barang terjual' },
          unit_price: { type: Type.NUMBER, description: 'Harga jual satuan dalam Rupiah (0 jika tidak tertulis)' },
          subtotal: { type: Type.NUMBER, description: 'Subtotal baris (qty x unit_price, atau 0 jika tidak tertulis)' },
        },
        required: ['raw_item_name', 'qty', 'unit_price', 'subtotal'],
      },
    },
  },
  required: ['date', 'raw_text', 'total_amount', 'items'],
};

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'penjualan.jpg';
}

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

  const fileEntry = formData.get('file');
  const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

  if (!file) {
    return NextResponse.json(
      { error: 'Pilih foto buku penjualan terlebih dahulu.' },
      { status: 400 }
    );
  }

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
  const buffer = Buffer.from(arrayBuffer);
  const base64 = buffer.toString('base64');

  const supabase = await createClient();

  let imageUrl = `data:${file.type};base64,${base64}`;
  let imagePath: string | undefined;
  let storageWarning: string | undefined;

  const objectPath = `sales/${profile.id}/${Date.now()}-${sanitizeFilename(file.name)}`;
  const { error: uploadError } = await supabase.storage
    .from('uploads')
    .upload(objectPath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    storageWarning =
      'Penyimpanan foto belum tersedia. Foto tetap dapat dipindai, namun tidak tersimpan permanen.';
  } else {
    const { data: signedData, error: signedError } = await supabase.storage
      .from('uploads')
      .createSignedUrl(objectPath, 60 * 60 * 24 * 30);

    if (signedError || !signedData?.signedUrl) {
      storageWarning =
        'Penyimpanan foto belum tersedia. Foto tetap dapat dipindai, namun tidak tersimpan permanen.';
    } else {
      imageUrl = signedData.signedUrl;
      imagePath = objectPath;
    }
  }

  const settings = await getAiSettings(supabase);
  const fallbackModel = process.env.AI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const start = Date.now();

  let parsed: z.infer<typeof SalesExtractSchema>;
  let latencyMs = 0;
  let usedModel = fallbackModel;

  try {
    const extractResult = await generateStructured({
      prompt: settings.income_prompt,
      schema: EXTRACT_SALES_SCHEMA,
      image: {
        base64,
        mimeType: file.type,
      },
    });
    latencyMs = extractResult.latency_ms;
    usedModel = extractResult.model;

    const validated = SalesExtractSchema.safeParse(extractResult.data);
    if (!validated.success) {
      const msg = 'Format data hasil pembacaan tidak sesuai buku penjualan.';
      await logAiCall(supabase, {
        user_id: profile.id,
        endpoint: 'extract_income',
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
    console.error('[extract-income]', errorMessage);
    await logAiCall(supabase, {
      user_id: profile.id,
      endpoint: 'extract_income',
      model: usedModel,
      status: 'error',
      error_message: errorMessage,
      items_extracted: 0,
      latency_ms: Date.now() - start,
    });
    return NextResponse.json(
      { error: 'Pembacaan foto buku penjualan gagal. Silakan coba lagi.' },
      { status: 502 }
    );
  }

  const { data: productsData } = await supabase
    .from('products')
    .select('id, name, aliases, unit, stock, default_price')
    .eq('owner_id', profile.id);

  const products = (productsData ?? []) as Pick<
    Product,
    'id' | 'name' | 'aliases' | 'unit' | 'stock' | 'default_price'
  >[];
  const productMap = new Map(products.map((p) => [p.id, p]));

  const enrichedItems = parsed.items.map((item) => {
    const match = matchProduct(item.raw_item_name, products, settings.fuzzy_threshold);
    const matchedProd = match.product_id ? productMap.get(match.product_id) : undefined;

    let unitPrice = item.unit_price;
    let subtotal = item.subtotal;

    if (unitPrice <= 0 && matchedProd?.default_price && matchedProd.default_price > 0) {
      unitPrice = Number(matchedProd.default_price);
      if (subtotal <= 0) {
        subtotal = Math.round(item.qty * unitPrice);
      }
    } else if (subtotal <= 0 && unitPrice > 0 && item.qty > 0) {
      subtotal = Math.round(item.qty * unitPrice);
    }

    return {
      raw_item_name: item.raw_item_name,
      qty: item.qty,
      unit_price: unitPrice,
      subtotal,
      product_id: match.product_id,
      matched_product_name: match.product_name,
      match_type: match.match_type,
      score: match.score,
      is_unknown_product: match.product_id === null,
    };
  });

  const computedTotal =
    parsed.total_amount > 0
      ? parsed.total_amount
      : enrichedItems.reduce((acc, row) => acc + row.subtotal, 0);

  const aiLogId = await logAiCall(supabase, {
    user_id: profile.id,
    endpoint: 'extract_income',
    model: usedModel,
    status: 'success',
    items_extracted: enrichedItems.length,
    latency_ms: latencyMs,
  });

  return NextResponse.json({
    ai_log_id: aiLogId,
    image_url: imageUrl,
    ...(imagePath ? { image_path: imagePath } : {}),
    ...(storageWarning ? { storage_warning: storageWarning } : {}),
    date: parsed.date,
    raw_text: parsed.raw_text,
    total_amount: computedTotal,
    items: enrichedItems,
  });
}
