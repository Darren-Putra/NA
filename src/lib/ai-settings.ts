import type { SupabaseClient } from '@supabase/supabase-js';
import type { AiSettings } from '@/lib/types';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  id: 1,
  pricelist_prompt:
    'Anda adalah asisten ekstraksi daftar harga supplier Indonesia. Ekstrak nama toko, lokasi, kontak, dan semua item produk beserta harga (angka murni dalam Rupiah tanpa simbol/pemisah ribuan) dan satuan (misalnya kg, pcs, dus, liter, sak). Jika nama toko, lokasi, atau kontak tidak ditemukan, isi string kosong.',
  income_prompt:
    'Anda adalah asisten ekstraksi catatan pemasukan harian dari foto buku tulis atau nota penjualan Indonesia. Baca seluruh tulisan secara teliti dan ekstrak tanggal (format YYYY-MM-DD, atau null jika tidak tertera), teks mentah hasil bacaan, total pemasukan (angka murni Rupiah), serta daftar item (nama item mentah, jumlah/qty, harga satuan, dan subtotal). Pastikan angka konsisten.',
  fuzzy_threshold: 0.7,
  price_anomaly_percent: 35,
  updated_at: new Date(0).toISOString(),
};

export async function getAiSettings(
  supabase: SupabaseClient
): Promise<AiSettings> {
  try {
    const { data, error } = await supabase
      .from('ai_settings')
      .select(
        'id, pricelist_prompt, income_prompt, fuzzy_threshold, price_anomaly_percent, updated_at'
      )
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      return DEFAULT_AI_SETTINGS;
    }

    return {
      id: 1,
      pricelist_prompt:
        typeof data.pricelist_prompt === 'string' && data.pricelist_prompt.trim()
          ? data.pricelist_prompt
          : DEFAULT_AI_SETTINGS.pricelist_prompt,
      income_prompt:
        typeof data.income_prompt === 'string' && data.income_prompt.trim()
          ? data.income_prompt
          : DEFAULT_AI_SETTINGS.income_prompt,
      fuzzy_threshold:
        typeof data.fuzzy_threshold === 'number'
          ? data.fuzzy_threshold
          : Number(data.fuzzy_threshold ?? DEFAULT_AI_SETTINGS.fuzzy_threshold),
      price_anomaly_percent:
        typeof data.price_anomaly_percent === 'number'
          ? data.price_anomaly_percent
          : Number(
              data.price_anomaly_percent ??
                DEFAULT_AI_SETTINGS.price_anomaly_percent
            ),
      updated_at: data.updated_at ?? DEFAULT_AI_SETTINGS.updated_at,
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}
