'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BookOpenCheck, AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inactiveFromQuery = searchParams.get('inactive') === '1';

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    inactiveFromQuery ? 'Akun Anda dinonaktifkan. Hubungi administrator.' : null
  );
  const [info, setInfo] = useState<string | null>(null);

  function switchTab(nextTab: 'login' | 'register') {
    if (nextTab === tab) return;
    setTab(nextTab);
    setError(null);
    setInfo(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const trimmedEmail = email.trim();

    if (tab === 'register' && !fullName.trim()) {
      setError('Nama pemilik toko wajib diisi.');
      return;
    }

    if (!trimmedEmail) {
      setError('Alamat email wajib diisi.');
      return;
    }

    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Format email tidak valid.');
      return;
    }

    if (!password) {
      setError('Kata sandi wajib diisi.');
      return;
    }

    if (password.length < 6) {
      setError('Kata sandi minimal 6 karakter.');
      return;
    }

    if (tab === 'register') {
      if (!confirmPassword) {
        setError('Konfirmasi kata sandi wajib diisi.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    }

    setLoading(true);
    try {
      const supabase = createClient();

      if (tab === 'login') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (signInError || !data.user) {
          setError('Email atau kata sandi salah.');
          return;
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('is_active')
          .eq('id', data.user.id)
          .maybeSingle();

        if (profile && profile.is_active === false) {
          await supabase.auth.signOut();
          setError('Akun Anda dinonaktifkan. Hubungi administrator.');
          return;
        }

        router.push('/');
        router.refresh();
        return;
      }

      const registerRes = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim(),
          shop_name: shopName.trim(),
          email: trimmedEmail,
          password,
        }),
      });

      const registerBody = (await registerRes.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;

      if (!registerRes.ok) {
        setError(
          registerBody?.error ??
            'Pendaftaran gagal. Periksa kembali data yang Anda masukkan.'
        );
        return;
      }

      const { error: autoSignInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (autoSignInError) {
        setInfo('Akun toko berhasil dibuat. Silakan masuk dengan email dan kata sandi Anda.');
        setTab('login');
        setPassword('');
        setConfirmPassword('');
        return;
      }

      router.push('/');
      router.refresh();
    } catch {
      setError('Layanan sedang tidak tersedia. Silakan coba beberapa saat lagi.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#F7F6F2] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E2DC] bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-white">
            <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#1C1917]">KasNiaga Ops</h1>
            <p className="text-xs text-[#57534E]">
              Stok produk jual, buku penjualan harian, & harga bahan baku
            </p>
          </div>
        </div>

        <div
          className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-[#F2F0EA] p-1"
          role="tablist"
          aria-label="Mode masuk atau daftar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            onClick={() => switchTab('login')}
            className={`min-h-11 rounded-md text-sm font-medium transition-colors ${
              tab === 'login'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'register'}
            onClick={() => switchTab('register')}
            className={`min-h-11 rounded-md text-sm font-medium transition-colors ${
              tab === 'register'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            Daftar Toko
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{info}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {tab === 'register' && (
            <>
              <div>
                <label
                  htmlFor="shop_name"
                  className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                >
                  Nama Toko / Usaha
                </label>
                <input
                  id="shop_name"
                  name="shop_name"
                  type="text"
                  autoComplete="organization"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="Ketik nama toko Anda"
                  className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white px-3.5 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="full_name"
                  className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                >
                  Nama Pemilik
                </label>
                <input
                  id="full_name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ketik nama lengkap Anda"
                  className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white px-3.5 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-sm font-medium text-[#1C1917]"
            >
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@domain.com"
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white px-3.5 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-sm font-medium text-[#1C1917]"
            >
              Kata Sandi
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white pr-11 pl-3.5 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#0F766E] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                className="absolute top-0 right-0 flex h-11 w-11 items-center justify-center rounded-r-lg text-[#57534E] hover:text-[#1C1917]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {tab === 'register' && (
              <p className="mt-1 text-xs text-[#57534E]">
                Gunakan minimal 6 karakter untuk keamanan akun toko Anda.
              </p>
            )}
          </div>

          {tab === 'register' && (
            <div>
              <label
                htmlFor="confirm_password"
                className="mb-1.5 block text-sm font-medium text-[#1C1917]"
              >
                Konfirmasi Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="confirm_password"
                  name="confirm_password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi Anda"
                  className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white pr-11 pl-3.5 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#0F766E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? 'Sembunyikan konfirmasi kata sandi'
                      : 'Lihat konfirmasi kata sandi'
                  }
                  className="absolute top-0 right-0 flex h-11 w-11 items-center justify-center rounded-r-lg text-[#57534E] hover:text-[#1C1917]"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          )}

          <Button type="submit" loading={loading} className="w-full">
            {tab === 'login' ? 'Masuk ke Toko Saya' : 'Buat Akun Toko'}
          </Button>
        </form>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[#F7F6F2] p-4">
          <p className="text-sm text-[#57534E]">Memuat halaman masuk...</p>
        </main>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
