import Link from 'next/link';
import { BookOpenCheck, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#F7F6F2] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E2DC] bg-white p-8 text-center shadow-xs">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0F766E]">
          <BookOpenCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="font-mono text-sm font-medium text-[#0F766E]">404</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1C1917]">
          Halaman Tidak Ditemukan
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          Maaf, halaman yang Anda cari tidak tersedia atau alamatnya sudah berubah.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white hover:bg-[#115E59]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Kembali ke Dasbor
          </Link>
        </div>
      </div>
    </main>
  );
}
