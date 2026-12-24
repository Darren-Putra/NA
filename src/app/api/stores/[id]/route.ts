import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const UpdateStoreSchema = z.object({
  name: z.string().trim().min(1, 'Nama supplier wajib diisi.').optional(),
  location: z.string().trim().nullable().optional(),
  contact: z.string().trim().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'ID supplier tidak valid.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = UpdateStoreSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data supplier tidak valid.' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('stores')
    .select('id, owner_id')
    .eq('id', id)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Supplier tidak ditemukan.' }, { status: 404 });
  }

  if (existing.owner_id && existing.owner_id !== profile.id && profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Anda hanya dapat mengubah data supplier milik sendiri.' },
      { status: 403 }
    );
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.location !== undefined) updates.location = parsed.data.location || null;
  if (parsed.data.contact !== undefined) updates.contact = parsed.data.contact || null;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: 'Tidak ada perubahan yang dikirim.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('stores')
    .update(updates)
    .eq('id', id)
    .select('id, owner_id, name, location, contact, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: 'Gagal memperbarui supplier.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ store: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'ID supplier tidak valid.' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from('stores')
    .select('id, owner_id')
    .eq('id', id)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Supplier tidak ditemukan.' }, { status: 404 });
  }

  if (existing.owner_id && existing.owner_id !== profile.id && profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Anda hanya dapat menghapus supplier milik sendiri.' },
      { status: 403 }
    );
  }

  const { error } = await supabase.from('stores').delete().eq('id', id);
  if (error) {
    return NextResponse.json(
      { error: 'Gagal menghapus supplier.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ deleted: true });
}
