import type { SupabaseClient } from '@supabase/supabase-js';

export interface AppSettings {
  registration_open: boolean;
  agent_enabled: boolean;
  market_price_enabled: boolean;
  daily_message_limit: number;
  max_agent_steps: number;
  announcement: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  registration_open: true,
  agent_enabled: true,
  market_price_enabled: true,
  daily_message_limit: 100,
  max_agent_steps: 8,
  announcement: '',
};

export async function getSettings(db: SupabaseClient): Promise<AppSettings> {
  const { data } = await db.from('app_settings').select('*').eq('id', 1).maybeSingle();
  return data ?? DEFAULT_SETTINGS;
}