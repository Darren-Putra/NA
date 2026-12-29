'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatDate, formatRupiah } from '@/lib/format';
import type { CashRow } from '@/lib/cashflow';

const input = 'min-h-11 rounded-[4px] border border-border-strong bg-surface px-3 text-sm';
const link = 'text-sm font-semibold text-accent underline';

const CATEGORIES = {
  keluar: ['Listrik', 'Sewa', 'Gaji', 'Transportasi', 'Perlengkapan', 'Lainnya', 'Ambilan pribadi'],
  masuk: ['Saldo awal', 'Modal pemilik', 'Pendapatan lain'],
};

interface Product { id: string; nama: string; satuan: string }

export function CashPanel({ rows, products, date }: { rows: CashRow[]; products: Product[]; date: string }) {
  const [type, setType] = useState<'keluar' | 'masuk'>('keluar');
  const [productId, setProductId] = useState('');
  const unit = products.find((p) => p.id === productId)?.satuan ?? 'satuan stok';
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');

  async function request(url: string, init: RequestInit) {
    setBusy(true);
    setInfo('');
    try {
      const res = await fetch(url, init);
      const data = await res.json();
      setInfo(res.ok ? (data.saved !== undefined ? `${data.saved} catatan disimpan.` : '') : data.error);
      if (res.ok) router.refresh();
      return res.ok;
    } catch {
      setInfo('Koneksi terputus.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function buy(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const total = Number(d.qty) * Number(d.price);
    const text = `Beli ${d.qty} ${d.unit} dari ${d.supplier} @ ${formatRupiah(Number(d.price))}.\n` +
      `Stok bertambah ${Number(d.qty) * Number(d.content)} ${unit}.\nKas keluar ${formatRupiah(total)}. Sudah benar?`;
    if (!window.confirm(text)) return;
    const body = JSON.stringify({ ...d, kind: 'purchase' });
    if (await request('/api/cash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })) {
      form.reset();
      setProductId('');
    }
  }

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = JSON.stringify(Object.fromEntries(new FormData(form)));
    if (await request('/api/cash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })) form.reset();
  }

  return (
    <Card eyebrow="Arus kas" title="Catatan Kas" description="Penjualan masuk otomatis. Catat pengeluaran dan pemasukan lain di sini.">
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <a className={link} href="/api/cash?file=data">Unduh Excel</a>
        <a className={link} href="/api/cash?file=template">Unduh template</a>
        <label className={`${link} cursor-pointer`}>
          Unggah template terisi
          <input
            type="file" accept=".xlsx" className="sr-only" disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const body = new FormData();
              body.append('file', file);
              e.target.value = '';
              void request('/api/cash', { method: 'POST', body });
            }}
          />
        </label>
      </div>

      <h3 className="mb-2 text-sm font-semibold">Beli stok (tunai)</h3>
      <form onSubmit={buy} className="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <select className={input} name="product_id" required value={productId} onChange={(e) => setProductId(e.target.value)} aria-label="Produk">
          <option value="">Pilih produk</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.nama} ({p.satuan})</option>)}
        </select>
        <input className={input} name="supplier" placeholder="Nama supplier" required />
        <input className={input} name="qty" type="number" step="any" min="0.01" placeholder="Jumlah beli, mis. 10" required />
        <input className={input} name="unit" placeholder="Satuan beli, mis. piring" required />
        <input className={input} name="content" type="number" step="any" min="0.01" placeholder={`1 satuan beli = berapa ${unit}?`} required />
        <input className={input} name="price" type="number" min="1" placeholder="Harga per satuan beli" required />
        <input className={input} name="date" type="date" defaultValue={date} max={date} required aria-label="Tanggal beli" />
        <Button type="submit" loading={busy}>Catat pembelian</Button>
      </form>

      <h3 className="mb-2 text-sm font-semibold">Catatan kas lain</h3>
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <input className={input} type="date" name="date" defaultValue={date} max={date} required aria-label="Tanggal" />
        <select className={input} name="type" value={type} onChange={(e) => setType(e.target.value as 'keluar' | 'masuk')} aria-label="Jenis">
          <option value="keluar">keluar</option>
          <option value="masuk">masuk</option>
        </select>
        <select className={input} name="category" aria-label="Kategori">
          {CATEGORIES[type].map((c) => <option key={c}>{c}</option>)}
        </select>
        <input className={input} name="note" placeholder="Keterangan" aria-label="Keterangan" />
        <input className={input} type="number" name="amount" min="1" placeholder="Jumlah" required aria-label="Jumlah" />
        <Button type="submit" loading={busy}>Simpan</Button>
      </form>
      {info && <p role="status" className="mt-2 text-sm text-muted">{info}</p>}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <tbody className="divide-y divide-border">
            {rows.map((r, i) => (
              <tr key={r.id ?? i}>
                <td className="py-2 pr-3">{formatDate(r.date)}</td>
                <td className="py-2 pr-3 font-semibold">{r.category}</td>
                <td className="py-2 pr-3 text-muted">{r.note}</td>
                <td className={`py-2 pr-3 text-right tabular-nums ${r.type === 'masuk' ? 'text-accent' : 'text-[#8E2F1F]'}`}>
                  {r.type === 'masuk' ? '+' : '−'} {formatRupiah(r.amount)}
                </td>
                <td className="py-2 text-right">
                  {r.id && !r.stock_qty && (
                    <button
                      className="text-muted underline" disabled={busy}
                      onClick={() => request(`/api/cash?id=${r.id}`, { method: 'DELETE' })}
                    >
                      Hapus
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}