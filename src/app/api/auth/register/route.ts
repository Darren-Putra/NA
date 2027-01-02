import { getSettings } from '@/lib/app-settings';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';

const registerSchema = z.object({
  full_name: z.string().trim().min(1, 'Nama pemilik wajib diisi.').max(120),
  shop_name: z.string().trim().max(120).optional().default(''),
  email: z.string().trim().email('Format email tidak valid.'),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter.').max(128),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Data pendaftaran tidak valid.' },
      { status: 400 }
    );
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Data pendaftaran tidak valid.';
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const { full_name, shop_name, email, password } = parsed.data;

  try {
    const admin = createAdminClient();
    if (!(await getSettings(admin)).registration_open) {
      return NextResponse.json({ error: 'Pendaftaran sedang ditutup.' }, { status: 403 });
    }
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name,
        shop_name: shop_name || null,
      },
    });

    if (error) {
      console.error('[api/auth/register]', error.message);
      const msg = error.message.toLowerCase();
      if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
        return NextResponse.json(
          { error: 'Email sudah terdaftar. Silakan masuk.' },
          { status: 409 }
        );
      }
      if (msg.includes('database error')) {
        return NextResponse.json(
          {
            error:
              'Gagal membuat profil toko. Hubungi administrator untuk memeriksa pengaturan database.',
          },
          { status: 500 }
        );
      }
      return NextResponse.json(
        { error: 'Pendaftaran gagal. Periksa kembali data yang Anda masukkan.' },
        { status: 400 }
      );
    }

    if (created.user && shop_name) {
      await admin
        .from('profiles')
        .update({ shop_name })
        .eq('id', created.user.id);
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error('[api/auth/register]', err);
    return NextResponse.json(
      { error: 'Layanan sedang tidak tersedia. Silakan coba beberapa saat lagi.' },
      { status: 503 }
    );
  }
}