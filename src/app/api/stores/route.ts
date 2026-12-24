import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { isMissingColumnError } from '@/lib/db-errors';

const CreateStoreSchema = z.object({
  name: z.string().trim().min(1, 'Nama supplier wajib diisi.'),
  location: z.string().trim().nullable().optional(),
  contact: z.string().trim().nullable().optional(),
});

export async function GET() {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('stores')
    .select('id, owner_id, name, location, contact, created_at')
    .eq('owner_id', profile.id)
    .order('name', { ascending: true });

  if (isMissingColumnError(error)) {
    const { data: legacyData, error: legacyErr } = await supabase
      .from('stores')
      .select('id, name, location, contact, created_at')
      .order('name', { ascending: true });
    if (legacyErr) {
      return NextResponse.json(
        { error: 'Gagal memuat daftar supplier.' },
        { status: 500 }
      );
    }
    return NextResponse.json({
      stores: (legacyData ?? []).map((s) => ({ ...s, owner_id: null })),
    });
  }

  if (error) {
    return NextResponse.json(
      { error: 'Gagal memuat daftar supplier.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ stores: data ?? [] });
}

export async function POST(request: Request) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = CreateStoreSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data supplier tidak valid.' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('stores')
    .insert({
      owner_id: profile.id,
      name: parsed.data.name,
      location: parsed.data.location || null,
      contact: parsed.data.contact || null,
    })
    .select('id, owner_id, name, location, contact, created_at')
    .single();

  if (isMissingColumnError(error)) {
    const { data: legacyData, error: legacyErr } = await supabase
      .from('stores')
      .insert({
        name: parsed.data.name,
        location: parsed.data.location || null,
        contact: parsed.data.contact || null,
      })
      .select('id, name, location, contact, created_at')
      .single();

    if (legacyErr || !legacyData) {
      return NextResponse.json(
        { error: 'Gagal menambahkan supplier.' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { store: { ...legacyData, owner_id: profile.id } },
      { status: 201 }
    );
  }

  if (error || !data) {
    return NextResponse.json(
      { error: 'Gagal menambahkan supplier.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ store: data }, { status: 201 });
}
