'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Pencil,
  Trash2,
  Eye,
  ReceiptText,
  Truck,
  Plus,
  Download,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatDate, formatRupiah } from '@/lib/format';

export interface MyIncomeItemRow {
  id: string;
  product_id: string | null;
  raw_item_name: string;
  qty: number;
  unit_price: number;
  subtotal: number;
}

export interface MyIncomeRow {
  id: string;
  date: string;
  discount_amount: number;
  extra_fee_amount: number;
  total_amount: number;
  item_summary: string;
  items: MyIncomeItemRow[];
  created_at: string;
}

export interface MyPriceRow {
  id: string;
  raw_product_name: string;
  price: number;
  unit: string | null;
  is_price_anomaly: boolean;
  recorded_at: string;
  store_name: string;
}

export interface DashboardProductOption {
  id: string;
  name: string;
  stock: number;
  unit: string;
  default_price: number | null;
}

interface DraftEditItem {
  key: string;
  product_id: string | null;
  raw_item_name: string;
  qty: number;
  unit_price: number;
}

interface MyDataSectionProps {
  initialIncomeLogs: MyIncomeRow[];
  initialIncomeTotal: number;
  initialPriceEntries: MyPriceRow[];
  initialPriceTotal: number;
  shopProducts: DashboardProductOption[];
}

const PAGE_SIZE = 15;

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function MyDataSection({
  initialIncomeLogs,
  initialIncomeTotal,
  initialPriceEntries,
  initialPriceTotal,
  shopProducts,
}: MyDataSectionProps) {
  const router = useRouter();
  const [tab, setTab] = useState<'income' | 'price'>(
    initialIncomeLogs.length === 0 && initialPriceEntries.length > 0 ? 'price' : 'income'
  );

  // Filter & pagination state
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activePreset, setActivePreset] = useState<'all' | 'today' | '7d' | 'month' | 'custom'>('all');
  const [page, setPage] = useState(1);

  const [incomeLogs, setIncomeLogs] = useState<MyIncomeRow[]>(initialIncomeLogs);
  const [incomeTotal, setIncomeTotal] = useState<number>(initialIncomeTotal);
  const [priceEntries, setPriceEntries] = useState<MyPriceRow[]>(initialPriceEntries);
  const [priceTotal, setPriceTotal] = useState<number>(initialPriceTotal);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Modals state
  const [viewingIncome, setViewingIncome] = useState<MyIncomeRow | null>(null);
  const [editingIncome, setEditingIncome] = useState<MyIncomeRow | null>(null);
  const [editingPrice, setEditingPrice] = useState<MyPriceRow | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<{
    type: 'income' | 'price';
    id: string;
    label: string;
  } | null>(null);

  // Edit income form state
  const [incomeDate, setIncomeDate] = useState('');
  const [incomeDiscount, setIncomeDiscount] = useState<number>(0);
  const [incomeExtraFee, setIncomeExtraFee] = useState<number>(0);
  const [editItems, setEditItems] = useState<DraftEditItem[]>([]);

  // Edit price form state
  const [priceName, setPriceName] = useState('');
  const [priceValue, setPriceValue] = useState('');
  const [priceUnit, setPriceUnit] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const itemKeyCounter = useRef(0);

  const fetchHistory = useCallback(
    async (
      targetTab: 'income' | 'price',
      targetFrom: string,
      targetTo: string,
      targetPage: number
    ) => {
      setLoadingList(true);
      setListError(null);
      try {
        const params = new URLSearchParams({
          type: targetTab,
          page: String(targetPage),
          pageSize: String(PAGE_SIZE),
        });
        if (targetFrom) params.set('from', targetFrom);
        if (targetTo) params.set('to', targetTo);

        const res = await fetch(`/api/history?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) {
          setListError(json.error ?? 'Gagal memuat riwayat data.');
          return;
        }
        if (targetTab === 'income') {
          setIncomeLogs((json.items ?? []) as MyIncomeRow[]);
          setIncomeTotal(Number(json.totalCount ?? 0));
        } else {
          setPriceEntries((json.items ?? []) as MyPriceRow[]);
          setPriceTotal(Number(json.totalCount ?? 0));
        }
      } catch {
        setListError('Gagal menghubungi server saat memuat riwayat.');
      } finally {
        setLoadingList(false);
      }
    },
    []
  );

  function applyPreset(preset: 'all' | 'today' | '7d' | 'month') {
    const now = new Date();
    const todayStr = toDateInputValue(now);
    setActivePreset(preset);
    setPage(1);

    let nextFrom = '';
    let nextTo = '';
    if (preset === 'today') {
      nextFrom = todayStr;
      nextTo = todayStr;
    } else if (preset === '7d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      nextFrom = toDateInputValue(start);
      nextTo = todayStr;
    } else if (preset === 'month') {
      nextFrom = `${todayStr.slice(0, 7)}-01`;
      nextTo = todayStr;
    }

    setFromDate(nextFrom);
    setToDate(nextTo);
    void fetchHistory(tab, nextFrom, nextTo, 1);
  }

  function handleExportCsv() {
    const params = new URLSearchParams({
      type: tab,
      format: 'csv',
    });
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    const link = document.createElement('a');
    link.href = `/api/history?${params.toString()}`;
    link.setAttribute('download', '');
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function openEditIncome(row: MyIncomeRow) {
    setError(null);
    setEditingIncome(row);
    setIncomeDate(row.date);
    setIncomeDiscount(Number(row.discount_amount ?? 0));
    setIncomeExtraFee(Number(row.extra_fee_amount ?? 0));
    setEditItems(
      row.items.length > 0
        ? row.items.map((it, idx) => ({
            key: it.id || `item-${idx}`,
            product_id: it.product_id ?? null,
            raw_item_name: it.raw_item_name,
            qty: Number(it.qty ?? 1),
            unit_price: Number(it.unit_price ?? 0),
          }))
        : [
            {
              key: `item-new-${++itemKeyCounter.current}`,
              product_id: null,
              raw_item_name: '',
              qty: 1,
              unit_price: 0,
            },
          ]
    );
  }

  function updateEditItem(key: string, patch: Partial<DraftEditItem>) {
    setEditItems((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  function handleSelectEditProduct(key: string, productId: string) {
    const prod = shopProducts.find((p) => p.id === productId) ?? null;
    setEditItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        if (!prod) {
          return { ...row, product_id: null };
        }
        return {
          ...row,
          product_id: prod.id,
          raw_item_name: row.raw_item_name.trim() ? row.raw_item_name : prod.name,
          unit_price:
            row.unit_price > 0
              ? row.unit_price
              : prod.default_price !== null
              ? prod.default_price
              : 0,
        };
      })
    );
  }

  function addEditItemRow() {
    setEditItems((prev) => [
      ...prev,
      {
        key: `item-new-${++itemKeyCounter.current}`,
        product_id: null,
        raw_item_name: '',
        qty: 1,
        unit_price: 0,
      },
    ]);
  }

  function removeEditItemRow(key: string) {
    setEditItems((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.key !== key)));
  }

  function openEditPrice(row: MyPriceRow) {
    setError(null);
    setEditingPrice(row);
    setPriceName(row.raw_product_name);
    setPriceValue(String(row.price));
    setPriceUnit(row.unit ?? 'pcs');
  }

  const editSubtotal = editItems.reduce(
    (sum, it) => sum + Math.round((Number(it.qty) || 0) * (Number(it.unit_price) || 0)),
    0
  );
  const editComputedTotal =
    editSubtotal - Math.max(0, Number(incomeDiscount) || 0) + Math.max(0, Number(incomeExtraFee) || 0);
  const editTotalNegative = editComputedTotal < 0;

  async function handleSaveIncome(e: FormEvent) {
    e.preventDefault();
    if (!editingIncome) return;

    const validItems = editItems.filter(
      (it) => it.raw_item_name.trim().length > 0 && Number(it.qty) > 0
    );
    if (validItems.length === 0) {
      setError('Minimal harus ada satu item penjualan dengan jumlah lebih dari 0.');
      return;
    }

    if (editTotalNegative) {
      setError('Total penjualan tidak boleh negatif. Kurangi nilai diskon terlebih dahulu.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/income/${editingIncome.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: incomeDate,
          discount_amount: Math.max(0, Number(incomeDiscount) || 0),
          extra_fee_amount: Math.max(0, Number(incomeExtraFee) || 0),
          items: validItems.map((it) => ({
            product_id: it.product_id,
            raw_item_name: it.raw_item_name.trim(),
            qty: Number(it.qty),
            unit_price: Number(it.unit_price) || 0,
            subtotal: Math.round(Number(it.qty) * (Number(it.unit_price) || 0)),
            is_unknown_product: !it.product_id,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Gagal memperbarui catatan penjualan.');
        return;
      }
      setEditingIncome(null);
      await fetchHistory(tab, fromDate, toDate, page);
      router.refresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePrice(e: FormEvent) {
    e.preventDefault();
    if (!editingPrice) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/price-entries/${editingPrice.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_product_name: priceName.trim(),
          price: Number(priceValue),
          unit: priceUnit.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Gagal memperbarui harga bahan.');
        return;
      }
      setEditingPrice(null);
      await fetchHistory(tab, fromDate, toDate, page);
      router.refresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTarget) return;
    setSaving(true);
    setError(null);
    try {
      const endpoint =
        deletingTarget.type === 'income'
          ? `/api/income/${deletingTarget.id}`
          : `/api/price-entries/${deletingTarget.id}`;
      const res = await fetch(endpoint, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Gagal menghapus data.');
        return;
      }
      setDeletingTarget(null);
      await fetchHistory(tab, fromDate, toDate, page);
      router.refresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  const activeTotal = tab === 'income' ? incomeTotal : priceTotal;
  const totalPages = Math.max(1, Math.ceil(activeTotal / PAGE_SIZE));
  const hasDateFilter = Boolean(fromDate || toDate);

  return (
    <>
      <Card
        eyebrow="Arsip toko"
        title="Riwayat Catatan Toko"
        description="Filter berdasarkan tanggal, telusuri seluruh catatan, atau ekspor laporan ke CSV."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Ekspor CSV
            </Button>
            <div
              className="flex items-center gap-5 border-b border-border"
              role="tablist"
              aria-label="Pilih riwayat toko"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'income'}
                onClick={() => {
                  setTab('income');
                  setPage(1);
                  void fetchHistory('income', fromDate, toDate, 1);
                }}
                className={`-mb-px min-h-10 border-b-2 px-0.5 text-[13px] transition-colors ${
                  tab === 'income'
                    ? 'border-accent font-semibold text-ink'
                    : 'border-transparent font-medium text-muted hover:text-ink'
                }`}
              >
                Penjualan ({incomeTotal})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'price'}
                onClick={() => {
                  setTab('price');
                  setPage(1);
                  void fetchHistory('price', fromDate, toDate, 1);
                }}
                className={`-mb-px min-h-10 border-b-2 px-0.5 text-[13px] transition-colors ${
                  tab === 'price'
                    ? 'border-accent font-semibold text-ink'
                    : 'border-transparent font-medium text-muted hover:text-ink'
                }`}
              >
                Harga Bahan ({priceTotal})
              </button>
            </div>
          </div>
        }
      >
        {/* Filter Rentang Tanggal + Preset */}
        <div className="mb-5 flex flex-col gap-3 rounded-[6px] border border-[#EAE3D4] bg-[#F9F5EC] p-3.5 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['today', 'Hari Ini'],
                ['7d', '7 Hari Terakhir'],
                ['month', 'Bulan Ini'],
                ['all', 'Semua'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`min-h-11 rounded-[4px] border px-3 text-xs font-medium transition-colors ${
                  activePreset === key
                    ? 'border-[#1E4D3B] bg-[#DCE7DE] text-[#173B2D]'
                    : 'border-[#CFC6B3] bg-surface text-[#3F433A] hover:bg-[#F1ECDF]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="history-from-date"
                className="mb-1 block text-xs font-medium text-[#5F6459]"
              >
                Dari Tanggal
              </label>
              <input
                id="history-from-date"
                name="history_from_date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setFromDate(val);
                  setActivePreset('custom');
                  setPage(1);
                  void fetchHistory(tab, val, toDate, 1);
                }}
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] bg-surface px-3 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="history-to-date"
                className="mb-1 block text-xs font-medium text-[#5F6459]"
              >
                Sampai Tanggal
              </label>
              <input
                id="history-to-date"
                name="history_to_date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setToDate(val);
                  setActivePreset('custom');
                  setPage(1);
                  void fetchHistory(tab, fromDate, val, 1);
                }}
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] bg-surface px-3 text-xs"
              />
            </div>
          </div>
        </div>

        {listError && (
          <p
            role="alert"
            className="mb-4 rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {listError}
          </p>
        )}

        {loadingList ? (
          <div className="py-10 text-center text-sm text-[#5F6459]" role="status">
            Memuat riwayat catatan...
          </div>
        ) : tab === 'income' ? (
          incomeLogs.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="h-8 w-8" />}
              title={
                hasDateFilter
                  ? 'Tidak ada catatan penjualan pada rentang tanggal ini'
                  : 'Belum ada catatan penjualan harian'
              }
              description={
                hasDateFilter
                  ? 'Ubah rentang tanggal atau tampilkan kembali seluruh catatan penjualan.'
                  : 'Pindai foto buku penjualan harian atau catat penjualan secara langsung agar stok otomatis terpotong.'
              }
              action={
                hasDateFilter ? (
                  <Button variant="secondary" onClick={() => applyPreset('all')}>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Reset Filter
                  </Button>
                ) : (
                  <Link
                    href="/income/scan"
                    className="inline-flex min-h-11 items-center justify-center rounded-[4px] bg-[#1E4D3B] px-4 text-sm font-medium text-white hover:bg-[#173B2D]"
                  >
                    Catat Buku Penjualan
                  </Link>
                )
              }
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel riwayat penjualan harian"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE3D4] text-xs font-semibold text-[#5F6459]">
                    <th className="py-2.5 pr-4">Tanggal</th>
                    <th className="py-2.5 pr-4">Ringkasan Barang Terjual</th>
                    <th className="py-2.5 pr-4">Total Penjualan</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DB]">
                  {incomeLogs.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F9F5EC]">
                      <td className="py-3 pr-4 font-medium whitespace-nowrap text-[#1A1C18]">
                        {formatDate(row.date)}
                      </td>
                      <td className="py-3 pr-4 text-[#3F433A]">
                        {row.item_summary}
                      </td>
                      <td className="py-3 pr-4 font-semibold whitespace-nowrap text-[#1A1C18] tabular-nums">
                        {formatRupiah(row.total_amount)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setViewingIncome(row)}
                            aria-label={`Lihat rincian penjualan ${formatDate(row.date)}`}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Rincian
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditIncome(row)}
                            aria-label={`Ubah penjualan ${formatDate(row.date)}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Ubah
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-700 hover:bg-red-50 hover:text-red-800"
                            onClick={() => {
                              setError(null);
                              setDeletingTarget({
                                type: 'income',
                                id: row.id,
                                label: `Penjualan ${formatDate(row.date)} (${formatRupiah(row.total_amount)})`,
                              });
                            }}
                            aria-label={`Hapus penjualan ${formatDate(row.date)}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Hapus
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : priceEntries.length === 0 ? (
          <EmptyState
            icon={<Truck className="h-8 w-8" />}
            title={
              hasDateFilter
                ? 'Tidak ada catatan harga bahan pada rentang tanggal ini'
                : 'Belum ada catatan harga bahan'
            }
            description={
              hasDateFilter
                ? 'Ubah rentang tanggal atau reset filter untuk melihat seluruh catatan harga bahan.'
                : 'Catat harga beli bahan mentah dari supplier agar mudah membandingkan modal belanja toko Anda.'
            }
            action={
              hasDateFilter ? (
                <Button variant="secondary" onClick={() => applyPreset('all')}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Reset Filter
                </Button>
              ) : (
                <Link
                  href="/pricelist/upload"
                  className="inline-flex min-h-11 items-center justify-center rounded-[4px] bg-[#1E4D3B] px-4 text-sm font-medium text-white hover:bg-[#173B2D]"
                >
                  Catat Harga Bahan
                </Link>
              )
            }
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel riwayat harga bahan"
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#EAE3D4] text-xs font-semibold text-[#5F6459]">
                  <th className="py-2.5 pr-4">Bahan / Kebutuhan</th>
                  <th className="py-2.5 pr-4">Supplier</th>
                  <th className="py-2.5 pr-4">Harga Beli</th>
                  <th className="py-2.5 pr-4">Tanggal Catat</th>
                  <th className="py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DB]">
                {priceEntries.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F9F5EC]">
                    <td className="py-3 pr-4 font-medium text-[#1A1C18]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{row.raw_product_name}</span>
                        {row.is_price_anomaly && (
                          <Badge variant="amber">Harga berubah tajam</Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-[#3F433A]">{row.store_name}</td>
                    <td className="py-3 pr-4 font-semibold text-[#1A1C18] tabular-nums">
                      {formatRupiah(row.price)}
                      {row.unit ? (
                        <span className="font-normal text-[#5F6459]"> / {row.unit}</span>
                      ) : null}
                    </td>
                    <td className="py-3 pr-4 text-[#5F6459]">
                      {formatDate(row.recorded_at)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditPrice(row)}
                          aria-label={`Ubah harga ${row.raw_product_name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Ubah
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-700 hover:bg-red-50 hover:text-red-800"
                          onClick={() => {
                            setError(null);
                            setDeletingTarget({
                              type: 'price',
                              id: row.id,
                              label: `${row.raw_product_name} (${formatRupiah(row.price)})`,
                            });
                          }}
                          aria-label={`Hapus harga ${row.raw_product_name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Hapus
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
        {activeTotal > 0 && (
          <div className="mt-4 flex flex-col gap-3 border-t border-[#EAE3D4] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#5F6459] tabular-nums">
              Halaman {page} dari {totalPages} ({activeTotal} catatan)
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || loadingList}
                onClick={() => {
                  const nextPage = Math.max(1, page - 1);
                  setPage(nextPage);
                  void fetchHistory(tab, fromDate, toDate, nextPage);
                }}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Sebelumnya
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages || loadingList}
                onClick={() => {
                  const nextPage = Math.min(totalPages, page + 1);
                  setPage(nextPage);
                  void fetchHistory(tab, fromDate, toDate, nextPage);
                }}
              >
                Berikutnya
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Rincian Penjualan Modal */}
      <Modal
        open={Boolean(viewingIncome)}
        onClose={() => setViewingIncome(null)}
        title={
          viewingIncome
            ? `Rincian Penjualan ${formatDate(viewingIncome.date)}`
            : 'Rincian Penjualan'
        }
      >
        {viewingIncome && (
          <div className="space-y-4">
            <div className="divide-y divide-[#EFE9DB] rounded-[4px] border border-[#DED7C7]">
              {viewingIncome.items.map((it) => (
                <div
                  key={it.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-[#1A1C18]">{it.raw_item_name}</p>
                    <p className="text-xs text-[#5F6459]">
                      {it.qty} x {formatRupiah(it.unit_price)}
                    </p>
                  </div>
                  <p className="font-semibold text-[#1A1C18] tabular-nums">
                    {formatRupiah(it.subtotal)}
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 border-t border-[#EAE3D4] pt-3 text-sm">
              <div className="flex items-center justify-between text-[#5F6459]">
                <span>Subtotal Item</span>
                <span className="font-medium text-[#1A1C18] tabular-nums">
                  {formatRupiah(
                    viewingIncome.items.reduce((sum, it) => sum + Number(it.subtotal || 0), 0)
                  )}
                </span>
              </div>
              {viewingIncome.discount_amount > 0 && (
                <div className="flex items-center justify-between text-[#5F6459]">
                  <span>Diskon (-)</span>
                  <span className="font-medium text-red-700 tabular-nums">
                    -{formatRupiah(viewingIncome.discount_amount)}
                  </span>
                </div>
              )}
              {viewingIncome.extra_fee_amount > 0 && (
                <div className="flex items-center justify-between text-[#5F6459]">
                  <span>Biaya Tambahan (+)</span>
                  <span className="font-medium text-[#1E4D3B] tabular-nums">
                    +{formatRupiah(viewingIncome.extra_fee_amount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-[#EAE3D4] pt-2 text-base font-bold text-[#1A1C18]">
                <span>Total Penjualan</span>
                <span className="tabular-nums">
                  {formatRupiah(viewingIncome.total_amount)}
                </span>
              </div>
            </div>

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setViewingIncome(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Penjualan Modal (Editable Items + Diskon + Biaya Tambahan) */}
      <Modal
        open={Boolean(editingIncome)}
        onClose={() => setEditingIncome(null)}
        title="Ubah Catatan Penjualan"
        description="Perubahan jumlah item produk jual otomatis menyesuaikan stok toko Anda."
        size="lg"
      >
        <form onSubmit={handleSaveIncome} className="space-y-4">
          {error && (
            <p
              role="alert"
              className="rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {error}
            </p>
          )}
          <div>
            <label
              htmlFor="edit-income-date"
              className="mb-1 block text-sm font-medium text-[#1A1C18]"
            >
              Tanggal Penjualan
            </label>
            <input
              id="edit-income-date"
              name="edit_income_date"
              type="date"
              required
              value={incomeDate}
              onChange={(e) => setIncomeDate(e.target.value)}
              className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm sm:max-w-xs"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-[#1A1C18]">Rincian Barang Terjual</p>
              <Button variant="secondary" size="sm" onClick={addEditItemRow}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Tambah Item
              </Button>
            </div>

            <div className="space-y-2.5">
              {editItems.map((it) => {
                const rowSub = Math.round((Number(it.qty) || 0) * (Number(it.unit_price) || 0));
                return (
                  <div
                    key={it.key}
                    className="grid grid-cols-1 gap-2 rounded-[4px] border border-[#DED7C7] bg-[#F9F5EC] p-3 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="space-y-1.5 sm:col-span-5">
                      <label
                        htmlFor={`edit-item-name-${it.key}`}
                        className="block text-xs font-medium text-[#5F6459]"
                      >
                        Nama Barang
                      </label>
                      <input
                        id={`edit-item-name-${it.key}`}
                        name={`edit_item_name_${it.key}`}
                        type="text"
                        required
                        value={it.raw_item_name}
                        onChange={(e) =>
                          updateEditItem(it.key, { raw_item_name: e.target.value })
                        }
                        placeholder="Nama produk terjual"
                        className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] bg-surface px-2.5 text-sm"
                      />
                      {shopProducts.length > 0 && (
                        <select
                          id={`edit-item-product-${it.key}`}
                          name={`edit_item_product_${it.key}`}
                          aria-label="Hubungkan produk jual toko"
                          value={it.product_id ?? ''}
                          onChange={(e) => handleSelectEditProduct(it.key, e.target.value)}
                          className="min-h-10 w-full rounded-[4px] border border-[#CFC6B3] bg-surface px-2 text-xs text-[#3F433A]"
                        >
                          <option value="">-- Tidak terhubung ke stok produk --</option>
                          {shopProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (Stok: {p.stock} {p.unit})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor={`edit-item-qty-${it.key}`}
                        className="mb-1 block text-xs font-medium text-[#5F6459]"
                      >
                        Jumlah
                      </label>
                      <input
                        id={`edit-item-qty-${it.key}`}
                        name={`edit_item_qty_${it.key}`}
                        type="number"
                        min={0.01}
                        step="any"
                        required
                        value={it.qty}
                        onChange={(e) =>
                          updateEditItem(it.key, { qty: Number(e.target.value) })
                        }
                        className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] bg-surface px-2.5 text-sm tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`edit-item-price-${it.key}`}
                        className="mb-1 block text-xs font-medium text-[#5F6459]"
                      >
                        Harga Satuan (Rp)
                      </label>
                      <input
                        id={`edit-item-price-${it.key}`}
                        name={`edit_item_price_${it.key}`}
                        type="number"
                        min={0}
                        required
                        value={it.unit_price}
                        onChange={(e) =>
                          updateEditItem(it.key, { unit_price: Number(e.target.value) })
                        }
                        className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] bg-surface px-2.5 text-sm tabular-nums"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 sm:col-span-2 sm:flex-col sm:items-end">
                      <span className="text-xs font-semibold text-[#1A1C18] tabular-nums">
                        {formatRupiah(rowSub)}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={editItems.length <= 1}
                        onClick={() => removeEditItemRow(it.key)}
                        aria-label={`Hapus baris ${it.raw_item_name || 'item'}`}
                        className="text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-income-discount"
                className="mb-1 block text-xs font-semibold text-[#5F6459]"
              >
                Diskon (Rp)
              </label>
              <input
                id="edit-income-discount"
                name="edit_income_discount"
                type="number"
                min={0}
                value={incomeDiscount}
                onChange={(e) =>
                  setIncomeDiscount(Math.max(0, Number(e.target.value) || 0))
                }
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="edit-income-extra-fee"
                className="mb-1 block text-xs font-semibold text-[#5F6459]"
              >
                Biaya Tambahan (Rp)
              </label>
              <input
                id="edit-income-extra-fee"
                name="edit_income_extra_fee"
                type="number"
                min={0}
                value={incomeExtraFee}
                onChange={(e) =>
                  setIncomeExtraFee(Math.max(0, Number(e.target.value) || 0))
                }
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5 rounded-[4px] border border-[#DED7C7] bg-[#F9F5EC] px-4 py-3 text-sm">
            <div className="flex items-center justify-between text-[#5F6459]">
              <span>Subtotal Item</span>
              <span className="font-medium text-[#1A1C18] tabular-nums">
                {formatRupiah(editSubtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#5F6459]">
              <span>Diskon (-)</span>
              <span className="font-medium text-red-700 tabular-nums">
                -{formatRupiah(Math.max(0, Number(incomeDiscount) || 0))}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#5F6459]">
              <span>Biaya Tambahan (+)</span>
              <span className="font-medium text-[#1E4D3B] tabular-nums">
                +{formatRupiah(Math.max(0, Number(incomeExtraFee) || 0))}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-[#DED7C7] pt-2 text-base font-bold text-[#1A1C18]">
              <span>Total Penjualan (Otomatis)</span>
              <span className={`tabular-nums ${editTotalNegative ? 'text-red-700' : ''}`}>
                {formatRupiah(editComputedTotal)}
              </span>
            </div>
          </div>

          {editTotalNegative && (
            <p
              role="alert"
              className="rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              Total penjualan tidak boleh negatif. Kurangi nilai diskon terlebih dahulu.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingIncome(null)}>
              Batal
            </Button>
            <Button type="submit" loading={saving} disabled={editTotalNegative}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Harga Bahan Modal */}
      <Modal
        open={Boolean(editingPrice)}
        onClose={() => setEditingPrice(null)}
        title="Ubah Catatan Harga Bahan"
      >
        <form onSubmit={handleSavePrice} className="space-y-4">
          {error && (
            <p className="rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          <div>
            <label
              htmlFor="edit-price-name"
              className="mb-1 block text-sm font-medium text-[#1A1C18]"
            >
              Nama Bahan / Kebutuhan
            </label>
            <input
              id="edit-price-name"
              name="edit_price_name"
              type="text"
              required
              value={priceName}
              onChange={(e) => setPriceName(e.target.value)}
              className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-price-val"
                className="mb-1 block text-sm font-medium text-[#1A1C18]"
              >
                Harga Beli (Rp)
              </label>
              <input
                id="edit-price-val"
                name="edit_price_val"
                type="number"
                min={0}
                required
                value={priceValue}
                onChange={(e) => setPriceValue(e.target.value)}
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="edit-price-unit"
                className="mb-1 block text-sm font-medium text-[#1A1C18]"
              >
                Satuan
              </label>
              <input
                id="edit-price-unit"
                name="edit_price_unit"
                type="text"
                required
                value={priceUnit}
                onChange={(e) => setPriceUnit(e.target.value)}
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingPrice(null)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Konfirmasi Hapus Modal */}
      <Modal
        open={Boolean(deletingTarget)}
        onClose={() => setDeletingTarget(null)}
        title="Konfirmasi Hapus"
        description={
          deletingTarget?.type === 'income'
            ? 'Menghapus catatan penjualan akan otomatis mengembalikan stok produk terkait.'
            : 'Tindakan ini tidak dapat dibatalkan.'
        }
      >
        {error && (
          <p className="mb-3 rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <p className="text-sm text-[#3F433A]">
          Apakah Anda yakin ingin menghapus{' '}
          <span className="font-semibold text-[#1A1C18]">
            {deletingTarget?.label}
          </span>
          ?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeletingTarget(null)}>
            Batal
          </Button>
          <Button variant="danger" loading={saving} onClick={handleConfirmDelete}>
            Ya, Hapus
          </Button>
        </div>
      </Modal>
    </>
  );
}
