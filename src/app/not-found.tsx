import Link from 'next/link';
import { BookOpenCheck, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md rounded-[6px] border border-border bg-surface p-8 text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-[4px] border border-accent-ring bg-accent-soft text-accent">
          <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="eyebrow text-accent">404 · Halaman hilang</p>
        <h1 className="mt-2 text-[30px] leading-tight font-semibold text-ink">
          Halaman Tidak Ditemukan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Maaf, halaman yang Anda cari tidak tersedia atau alamatnya sudah berubah.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[4px] bg-accent px-5 text-sm font-semibold text-[#F7F3E8] hover:bg-accent-hover"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Kembali ke Dasbor
          </Link>
        </div>
      </div>
    </main>
  );
}
