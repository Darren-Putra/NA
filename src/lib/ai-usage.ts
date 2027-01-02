import { createClient } from '@/lib/supabase/server';

/** Catat pemakaian token. Gagal mencatat tidak boleh menggagalkan fitur. */
export async function logUsage(feature: string, model: string, prompt = 0, completion = 0) {
  try {
    const db = await createClient();
    const { error } = await db.from('ai_usage').insert({ feature, model, prompt_tokens: prompt, completion_tokens: completion });
    if (error) console.error('[token]', error.message);
  } catch (err) {
    console.error('[token]', err);
  }
}