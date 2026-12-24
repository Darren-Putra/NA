import type { SupabaseClient } from '@supabase/supabase-js';
import type { AiEndpoint, AiLogStatus } from '@/lib/types';

export interface LogAiCallInput {
  user_id: string | null;
  endpoint: AiEndpoint;
  model: string;
  status: AiLogStatus;
  error_message?: string | null;
  items_extracted: number;
  latency_ms: number;
}

export async function logAiCall(
  supabase: SupabaseClient,
  input: LogAiCallInput
): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from('ai_logs')
      .insert({
        user_id: input.user_id,
        endpoint: input.endpoint,
        model: input.model,
        status: input.status,
        error_message: input.error_message ?? null,
        items_extracted: input.items_extracted,
        items_edited: 0,
        latency_ms: Math.max(0, Math.round(input.latency_ms)),
      })
      .select('id')
      .single();

    if (error || !data) {
      return null;
    }

    return data.id as string;
  } catch {
    return null;
  }
}
