import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const Body = z.object({
  registration_open: z.boolean(),
  agent_enabled: z.boolean(),
  market_price_enabled: z.boolean(),
  daily_message_limit: z.coerce.number().int().min(1).max(1000),
  max_agent_steps: z.coerce.number().int().min(2).max(12),
  announcement: z.string().trim().max(200),
});

export async function PUT(request: Request) {
  const profile = await requireUser();
  if (profile instanceof NextResponse) return profile;
  if (profile.role !== 'admin') return NextResponse.json({ error: 'Khusus admin.' }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Isian tidak valid.' }, { status: 400 });
  const { data, error } = await (await createClient()).from('app_settings')
    .update({ ...parsed.data, updated_at: new Date().toISOString() }).eq('id', 1).select('id').maybeSingle();
  if (error || !data) return NextResponse.json({ error: 'Gagal menyimpan. Sudah menjalankan schema.sql?' }, { status: 500 });
  return NextResponse.json({ ok: true });
}