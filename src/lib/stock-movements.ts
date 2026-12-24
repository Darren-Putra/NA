import type { SupabaseClient } from '@supabase/supabase-js';
import type { StockMovementReason } from './types';

export const STOCK_MOVEMENT_LABELS: Record<StockMovementReason, string> = {
  initial_stock: 'Stok Awal',
  manual_adjustment: 'Penyesuaian Manual',
  sale_deduction: 'Penjualan',
  sale_edit_adjustment: 'Ubah Penjualan',
  sale_delete_restore: 'Hapus Penjualan',
};

export interface RecordStockMovementParams {
  product_id: string;
  user_id: string;
  change_amount: number;
  stock_before: number;
  stock_after: number;
  reason_type: StockMovementReason;
  reference_id?: string | null;
  note?: string | null;
}

export async function recordStockMovement(
  supabase: SupabaseClient,
  params: RecordStockMovementParams
): Promise<void> {
  if (params.change_amount === 0) return;

  const { error } = await supabase.from('stock_movements').insert({
    product_id: params.product_id,
    user_id: params.user_id,
    change_amount: params.change_amount,
    stock_before: params.stock_before,
    stock_after: params.stock_after,
    reason_type: params.reason_type,
    reference_id: params.reference_id ?? null,
    note: params.note ?? null,
  });

  if (error) {
    // Abaikan jika tabel stock_movements belum dimigrasi agar alur utama tetap berjalan
    if (error.code !== 'PGRST205' && error.code !== '42P01') {
      console.error('[stock-movements]', error.message);
    }
  }
}
