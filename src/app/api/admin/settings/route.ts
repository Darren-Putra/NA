import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const UpdateSettingsSchema = z.object({
  pricelist_prompt: z.string().trim().min(10, 'Prompt pricelist terlalu pendek.'),
  income_prompt: z.string().trim().min(10, 'Prompt pemasukan terlalu pendek.'),
  fuzzy_threshold: z.coerce.number().min(0).max(1),
  price_anomaly_percent: z.coerce.number().min(1).max(500),
});

export async function PATCH(request: Request) {
  const authResult = await requireAdmin();
  if (authResult instanceof NextResponse) return authResult;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body JSON tidak valid.' }, { status: 400 });
  }

  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Pengaturan ekstraksi tidak valid.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('ai_settings')
    .update({
      pricelist_prompt: parsed.data.pricelist_prompt,
      income_prompt: parsed.data.income_prompt,
      fuzzy_threshold: parsed.data.fuzzy_threshold,
      price_anomaly_percent: parsed.data.price_anomaly_percent,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1)
    .select('*')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: 'Gagal menyimpan pengaturan ekstraksi.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ settings: data });
}
