import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const AdminUpdateUserSchema = z.object({
  full_name: z.string().trim().min(1, 'Nama pemilik wajib diisi.').max(120).optional(),
  shop_name: z.string().trim().max(120).nullable().optional(),
  role: z.enum(['user', 'admin']).optional(),
  is_active: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAdmin();
  if (authResult instanceof NextResponse) return authResult;
  const adminProfile = authResult;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'ID pengguna tidak valid.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = AdminUpdateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data pengguna tidak valid.' },
      { status: 400 }
    );
  }

  if (id === adminProfile.id) {
    if (parsed.data.role === 'user') {
      return NextResponse.json(
        { error: 'Anda tidak dapat menurunkan peran akun sendiri.' },
        { status: 400 }
      );
    }
    if (parsed.data.is_active === false) {
      return NextResponse.json(
        { error: 'Anda tidak dapat menonaktifkan akun sendiri.' },
        { status: 400 }
      );
    }
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.full_name !== undefined) updates.full_name = parsed.data.full_name;
  if (parsed.data.shop_name !== undefined) {
    updates.shop_name = parsed.data.shop_name || null;
  }
  if (parsed.data.role !== undefined) updates.role = parsed.data.role;
  if (parsed.data.is_active !== undefined) updates.is_active = parsed.data.is_active;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: 'Tidak ada perubahan yang dikirim.' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', id)
    .select('id, full_name, shop_name, role, is_active, created_at')
    .single();

  if (error || !data) {
    if (error?.code === '42703') {
      return NextResponse.json(
        { error: 'Skema database perlu diperbarui terlebih dahulu melalui skrip SQL terbaru.' },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: 'Gagal memperbarui data pengguna.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ user: data });
}
