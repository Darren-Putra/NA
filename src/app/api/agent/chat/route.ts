import { getSettings } from '@/lib/app-settings';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { runAgent, type History } from '@/lib/agent/run';

const Body = z.object({
  session_id: z.string().uuid().nullable().optional(),
  message: z.string().trim().min(1).max(1000),
});
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// ?session_id=... memuat sesi tertentu. Tanpa parameter: hanya daftar sesi.
export async function GET(request: Request) {
  const profile = await requireUser();
  if (profile instanceof NextResponse) return profile;
  const supabase = await createClient();
  const sessionId = new URL(request.url).searchParams.get('session_id');

  const { data: sessions, error } = await supabase
    .from('agent_sessions').select('id, title, created_at').eq('owner_id', profile.id)
    .order('created_at', { ascending: false }).limit(30);
  if (error) return fail('Gagal memuat riwayat. Pastikan agent.sql sudah dijalankan.', 500);
  if (!sessionId || !sessions.some((s) => s.id === sessionId)) {
    return NextResponse.json({ sessions, messages: [], actions: [] });
  }
  const [messages, actions] = await Promise.all([
    supabase.from('agent_messages').select('id, role, content, steps, created_at').eq('session_id', sessionId).order('created_at'),
    supabase.from('agent_actions').select('id, type, payload, status, result, created_at').eq('session_id', sessionId).order('created_at'),
  ]);
  return NextResponse.json({ sessions, messages: messages.data ?? [], actions: actions.data ?? [] });
}

export async function DELETE(request: Request) {
  const profile = await requireUser();
  if (profile instanceof NextResponse) return profile;
  const sessionId = z.string().uuid().safeParse(new URL(request.url).searchParams.get('session_id'));
  if (!sessionId.success) return fail('Sesi tidak valid.', 400);
  const supabase = await createClient();
  const { error } = await supabase.from('agent_sessions').delete().eq('id', sessionId.data).eq('owner_id', profile.id);
  return error ? fail('Gagal menghapus sesi.', 500) : NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const profile = await requireUser();
  if (profile instanceof NextResponse) return profile;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Pesan kosong atau terlalu panjang.', 400);
  const { message } = parsed.data;
  const supabase = await createClient();

  const settings = await getSettings(supabase);
  if (!settings.agent_enabled) return fail('Asisten sedang dinonaktifkan oleh admin.', 503);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const { count: today } = await supabase
    .from('agent_messages').select('id', { count: 'exact', head: true })
    .eq('owner_id', profile.id).eq('role', 'user').gte('created_at', `${day}T00:00:00+07:00`);
  if ((today ?? 0) >= settings.daily_message_limit) return fail('Batas pesan hari ini sudah habis.', 429);

  const { count } = await supabase
    .from('agent_messages').select('id', { count: 'exact', head: true })
    .eq('owner_id', profile.id).eq('role', 'user')
    .gte('created_at', new Date(Date.now() - 60_000).toISOString());
  if ((count ?? 0) >= 8) return fail('Terlalu banyak perintah. Tunggu satu menit.', 429);

  let sessionId = parsed.data.session_id;
  if (sessionId) {
    const { data } = await supabase.from('agent_sessions').select('id')
      .eq('id', sessionId).eq('owner_id', profile.id).maybeSingle();
    if (!data) return fail('Sesi tidak ditemukan.', 404);
  } else {
    const { data, error } = await supabase.from('agent_sessions')
      .insert({ owner_id: profile.id, title: message.slice(0, 60) }).select('id').single();
    if (error) return fail('Gagal membuat sesi. Pastikan agent.sql sudah dijalankan.', 500);
    sessionId = data.id as string;
  }

  const { data: history } = await supabase.from('agent_messages').select('role, content')
    .eq('session_id', sessionId).order('created_at', { ascending: false }).limit(10);
  const past: History[] = (history ?? []).reverse().map((m) => ({
    role: m.role === 'model' ? 'assistant' : 'user',
    content: m.content as string,
  }));
  past.push({ role: 'user', content: message });

  const base = { session_id: sessionId, owner_id: profile.id };
  await supabase.from('agent_messages').insert({ ...base, role: 'user', content: message });

  try {
    const { text, steps } = await runAgent({ supabase, userId: profile.id, sessionId: sessionId! }, past);
    await supabase.from('agent_messages').insert({ ...base, role: 'model', content: text, steps });
    return NextResponse.json({ session_id: sessionId });
  } catch (err) {
    console.error('[agent]', err);
    return NextResponse.json({ error: 'Asisten sedang tidak bisa dihubungi. Coba lagi.', session_id: sessionId }, { status: 502 });
  }
}