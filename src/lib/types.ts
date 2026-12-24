export type UserRole = 'user' | 'admin';
export type AiEndpoint = 'extract_pricelist' | 'extract_income';
export type AiLogStatus = 'success' | 'error';
export type StockMovementReason =
  | 'initial_stock'
  | 'manual_adjustment'
  | 'sale_deduction'
  | 'sale_edit_adjustment'
  | 'sale_delete_restore';

export interface Profile {
  id: string;
  full_name: string | null;
  shop_name: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface Store {
  id: string;
  owner_id: string | null;
  name: string;
  location: string | null;
  contact: string | null;
  created_at: string;
}

export interface Product {
  id: string;
  owner_id: string | null;
  name: string;
  aliases: string[];
  unit: string;
  stock: number;
  default_price: number | null;
  created_at: string;
}

export interface PriceEntry {
  id: string;
  store_id: string;
  raw_product_name: string;
  price: number;
  unit: string | null;
  is_price_anomaly: boolean;
  anomaly_note: string | null;
  recorded_at: string;
  created_by: string;
}

export interface IncomeLog {
  id: string;
  date: string;
  image_url: string | null;
  raw_text: string | null;
  discount_amount: number;
  extra_fee_amount: number;
  total_amount: number;
  created_by: string;
  edited_by: string | null;
  ai_original_json: Record<string, unknown> | null;
  created_at: string;
}

export interface StockMovement {
  id: string;
  product_id: string;
  user_id: string;
  change_amount: number;
  stock_before: number;
  stock_after: number;
  reason_type: StockMovementReason;
  reference_id: string | null;
  note: string | null;
  created_at: string;
  product_name?: string;
  product_unit?: string;
}

export interface IncomeItem {
  id: string;
  income_log_id: string;
  product_id: string | null;
  raw_item_name: string;
  qty: number;
  unit_price: number;
  subtotal: number;
  is_unknown_product: boolean;
}

export interface AiLog {
  id: string;
  user_id: string | null;
  endpoint: AiEndpoint;
  model: string;
  status: AiLogStatus;
  error_message: string | null;
  items_extracted: number;
  items_edited: number;
  latency_ms: number;
  created_at: string;
}

export interface AiSettings {
  id: number;
  pricelist_prompt: string;
  income_prompt: string;
  fuzzy_threshold: number;
  price_anomaly_percent: number;
  updated_at: string;
}
