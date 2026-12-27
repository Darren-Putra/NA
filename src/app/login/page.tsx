'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BookOpenCheck,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Package,
  ReceiptText,
  Truck,
  Sparkles,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/Button';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INPUT_CLASS =
  'min-h-11 w-full rounded-[4px] border border-border-strong bg-surface px-3.5 text-sm text-ink placeholder:text-[#8A8D80] transition-colors focus:border-accent focus:outline-none';

const HIGHLIGHTS = [
  {
    no: '01',
    icon: Package,
    title: 'Stok & produk jual',
    body: 'Pantau jumlah barang dan harga jual tanpa hitung ulang di kertas.',
  },
  {
    no: '02',
    icon: ReceiptText,
    title: 'Buku penjualan harian',
    body: 'Foto catatan penjualan, biar sistem yang merapikan rinciannya.',
  },
  {
    no: '03',
    icon: Sparkles,
    title: 'Asisten restock',
    body: 'Bandingkan harga supplier dan setujui pesanan sebelum dikirim.',
  },
];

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
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[1.05fr_1fr]">
      {/* Panel kiri: identitas toko */}
      <section className="relative hidden overflow-hidden bg-[#12231D] px-12 py-12 text-[#F4EFE4] lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.16] ledger-rule"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-24 -bottom-32 h-[420px] w-[420px] rounded-full border border-[#F4EFE4]/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-8 -bottom-16 h-[300px] w-[300px] rounded-full border border-[#D9A441]/20"
          aria-hidden="true"
        />

        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#F4EFE4] text-[#12231D]">
            <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-display text-[21px] leading-none font-semibold">KasNiaga</p>
            <p className="eyebrow mt-1 text-[#8FA093]">Ops · Buku Toko UMKM</p>
          </div>
        </div>

        <div className="relative max-w-[520px]">
          <p className="eyebrow text-[#D9A441]">Pembukuan warung &amp; toko</p>
          <h1 className="font-display mt-4 text-[44px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#F4EFE4] xl:text-[52px]">
            Toko rapi.
            <br />
            Catatan yang bicara.
          </h1>
          <p className="mt-5 max-w-[440px] text-[15px] leading-relaxed text-[#C9D2C6]">
            Satu buku kerja untuk stok produk jual, penjualan harian, dan harga bahan baku —
            ditemani asisten yang menyiapkan pesanan, lalu menunggu persetujuan Anda.
          </p>
        </div>

        <ul className="relative grid grid-cols-1 gap-4 xl:grid-cols-3">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <li
                key={item.no}
                className="rounded-[4px] border border-[#F4EFE4]/12 bg-surface/[0.04] p-4 backdrop-blur-[1px]"
              >
                <div className="flex items-center justify-between">
                  <Icon className="h-4 w-4 text-[#D9A441]" aria-hidden="true" />
                  <span className="font-mono text-[10px] tracking-[0.12em] text-[#8FA093]">
                    {item.no}
                  </span>
                </div>
                <p className="mt-3 text-sm font-semibold text-[#F4EFE4]">{item.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#A9B6A8]">{item.body}</p>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Panel kanan: formulir */}
      <section className="flex items-center justify-center px-5 py-10 sm:px-10 lg:py-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#12231D] text-[#F4EFE4]">
              <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-[20px] leading-none font-semibold text-ink">
                KasNiaga
              </p>
              <p className="eyebrow mt-1 text-muted">Ops · Buku Toko</p>
            </div>
          </div>

          <div className="mb-7">
            <p className="eyebrow text-muted">
              {tab === 'login' ? 'Selamat datang kembali' : 'Buka buku baru'}
            </p>
            <h2 className="font-display mt-2 text-[30px] leading-[1.12] font-semibold text-ink">
              {tab === 'login' ? 'Masuk ke buku toko.' : 'Daftarkan toko Anda.'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {tab === 'login'
                ? 'Lanjutkan pembukuan stok, penjualan, dan belanja bahan dari tempat terakhir.'
                : 'Cukup nama, email, dan kata sandi. Bisa langsung dipakai tanpa pasang aplikasi.'}
            </p>
          </div>

          <div
            className="mb-6 flex gap-6 border-b border-border"
            role="tablist"
            aria-label="Mode masuk atau daftar"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => switchTab('login')}
              className={`-mb-px min-h-11 border-b-2 px-0.5 text-sm transition-colors ${
                tab === 'login'
                  ? 'border-accent font-semibold text-ink'
                  : 'border-transparent font-medium text-muted hover:text-ink'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              onClick={() => switchTab('register')}
              className={`-mb-px min-h-11 border-b-2 px-0.5 text-sm transition-colors ${
                tab === 'register'
                  ? 'border-accent font-semibold text-ink'
                  : 'border-transparent font-medium text-muted hover:text-ink'
              }`}
            >
              Daftar Toko
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-[4px] border border-[#E0B3A7] border-l-[3px] border-l-[#8E2F1F] bg-[#FBF1ED] px-3.5 py-3 text-sm text-[#7A2719]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-[4px] border border-[#A9C4B2] border-l-[3px] border-l-accent bg-[#F3F8F2] px-3.5 py-3 text-sm text-[#173B2D]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{info}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {tab === 'register' && (
              <>
                <div>
                  <label htmlFor="shop_name" className="mb-1.5 block text-[13px] font-semibold text-ink">
                    Nama Toko / Usaha
                  </label>
                  <input
                    id="shop_name"
                    name="shop_name"
                    type="text"
                    autoComplete="organization"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Contoh: Warung Bu Sri"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="full_name" className="mb-1.5 block text-[13px] font-semibold text-ink">
                    Nama Pemilik
                  </label>
                  <input
                    id="full_name"
                    name="full_name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nama lengkap Anda"
                    className={INPUT_CLASS}
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="email" className="mb-1.5 block text-[13px] font-semibold text-ink">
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
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-[13px] font-semibold text-ink">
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
                  className={`${INPUT_CLASS} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute top-0 right-0 flex h-11 w-11 items-center justify-center rounded-r-[4px] text-muted hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {tab === 'register' && (
                <p className="mt-1.5 text-xs text-muted">
                  Minimal 6 karakter.
                </p>
              )}
            </div>

            {tab === 'register' && (
              <div>
                <label
                  htmlFor="confirm_password"
                  className="mb-1.5 block text-[13px] font-semibold text-ink"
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
                    className={`${INPUT_CLASS} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? 'Sembunyikan konfirmasi kata sandi'
                        : 'Lihat konfirmasi kata sandi'
                    }
                    className="absolute top-0 right-0 flex h-11 w-11 items-center justify-center rounded-r-[4px] text-muted hover:text-ink"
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

            <Button type="submit" loading={loading} className="mt-2 w-full" size="lg">
              {tab === 'login' ? 'Masuk ke Toko Saya' : 'Buat Akun Toko'}
            </Button>
          </form>

          <div className="mt-8 flex items-center gap-3 border-t border-border pt-5 text-xs text-muted">
            <Truck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Data toko tersimpan di akun Anda sendiri. Jangan bagikan kata sandi ke siapa pun.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-canvas p-4">
          <p className="eyebrow text-muted">Memuat halaman masuk...</p>
        </main>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
