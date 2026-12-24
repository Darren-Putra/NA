import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { isMissingColumnError } from '@/lib/db-errors';

const UpdateProfileSchema = z.object({
  full_name: z.string().trim().min(1, 'Nama pemilik wajib diisi.').max(120).optional(),
  shop_name: z.string().trim().max(120).nullable().optional(),
});

export async function PATCH(request: Request) {
  const authResult = await requireUser();
  if (authResult instanceof NextResponse) return authResult;
  const profile = authResult;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format data tidak valid.' }, { status: 400 });
  }

  const parsed = UpdateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Data profil tidak valid.' },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.full_name !== undefined) updates.full_name = parsed.data.full_name;
  if (parsed.data.shop_name !== undefined) {
    updates.shop_name = parsed.data.shop_name || null;
  }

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
    .eq('id', profile.id)
    .select('id, full_name, shop_name, role, is_active, created_at')
    .single();

  if (isMissingColumnError(error)) {
    const legacyUpdates: Record<string, unknown> = {};
    if (parsed.data.full_name !== undefined) {
      legacyUpdates.full_name = parsed.data.full_name;
    }

    let legacyProfile: Record<string, unknown> | null = null;
    if (Object.keys(legacyUpdates).length > 0) {
      const { data: updatedLegacy, error: legacyErr } = await supabase
        .from('profiles')
        .update(legacyUpdates)
        .eq('id', profile.id)
        .select('id, full_name, role, is_active, created_at')
        .single();
      if (legacyErr || !updatedLegacy) {
        return NextResponse.json(
          { error: 'Gagal menyimpan informasi toko.' },
          { status: 500 }
        );
      }
      legacyProfile = updatedLegacy;
    } else {
      const { data: currentLegacy } = await supabase
        .from('profiles')
        .select('id, full_name, role, is_active, created_at')
        .eq('id', profile.id)
        .single();
      legacyProfile = currentLegacy;
    }

    const metaUpdate: Record<string, unknown> = {};
    if (parsed.data.full_name !== undefined) metaUpdate.full_name = parsed.data.full_name;
    if (parsed.data.shop_name !== undefined) metaUpdate.shop_name = parsed.data.shop_name || null;

    if (Object.keys(metaUpdate).length > 0) {
      await supabase.auth.updateUser({ data: metaUpdate });
    }

    return NextResponse.json({
      profile: {
        ...(legacyProfile ?? {
          id: profile.id,
          full_name: parsed.data.full_name ?? profile.full_name,
          role: profile.role,
          is_active: profile.is_active,
          created_at: profile.created_at,
        }),
        shop_name:
          parsed.data.shop_name !== undefined
            ? parsed.data.shop_name || null
            : profile.shop_name,
      },
    });
  }

  if (error || !data) {
    return NextResponse.json(
      { error: 'Gagal menyimpan informasi toko.' },
      { status: 500 }
    );
  }

  const metaSync: Record<string, unknown> = {};
  if (parsed.data.full_name !== undefined) metaSync.full_name = parsed.data.full_name;
  if (parsed.data.shop_name !== undefined) metaSync.shop_name = parsed.data.shop_name || null;
  if (Object.keys(metaSync).length > 0) {
    await supabase.auth.updateUser({ data: metaSync }).catch(() => {});
  }

  return NextResponse.json({ profile: data });
}
