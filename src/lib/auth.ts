import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/lib/types';

export interface CurrentProfileResult {
  user: User;
  profile: Profile;
}

export async function getCurrentProfile(): Promise<CurrentProfileResult | null> {
  await cookies();

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const metaShopName =
    typeof user.user_metadata?.shop_name === 'string'
      ? user.user_metadata.shop_name.trim() || null
      : null;

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, shop_name, role, is_active, created_at')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError && profileError.code === '42703') {
    const { data: legacyProfile } = await supabase
      .from('profiles')
      .select('id, full_name, role, is_active, created_at')
      .eq('id', user.id)
      .maybeSingle();

    if (!legacyProfile) return null;
    return {
      user,
      profile: {
        ...(legacyProfile as Omit<Profile, 'shop_name'>),
        shop_name: metaShopName,
      },
    };
  }

  if (profileError || !profile) {
    return null;
  }

  const typedProfile = profile as Profile;
  return {
    user,
    profile: {
      ...typedProfile,
      shop_name: typedProfile.shop_name?.trim() || metaShopName,
    },
  };
}

export async function requireUser(): Promise<Profile | NextResponse> {
  const current = await getCurrentProfile();

  if (!current) {
    return NextResponse.json(
      { error: 'Anda harus masuk terlebih dahulu.' },
      { status: 401 }
    );
  }

  if (!current.profile.is_active) {
    return NextResponse.json(
      { error: 'Akun Anda dinonaktifkan. Silakan hubungi administrator.' },
      { status: 403 }
    );
  }

  return current.profile;
}

export async function requireAdmin(): Promise<Profile | NextResponse> {
  const current = await getCurrentProfile();

  if (!current) {
    return NextResponse.json(
      { error: 'Anda harus masuk terlebih dahulu.' },
      { status: 401 }
    );
  }

  if (!current.profile.is_active || current.profile.role !== 'admin') {
    return NextResponse.json(
      { error: 'Akses ditolak. Hanya administrator yang dapat melakukan tindakan ini.' },
      { status: 403 }
    );
  }

  return current.profile;
}
