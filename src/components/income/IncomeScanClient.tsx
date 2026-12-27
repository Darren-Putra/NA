'use client';

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Plus,
  Trash2,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Link2,
  PackagePlus,
  Camera,
  PenLine,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { AiProgressPanel } from '@/components/ui/AiProgressPanel';
import { Toast, type ToastMessage } from '@/components/ui/Toast';
import { formatRupiah } from '@/lib/format';

export interface ShopProductOption {
  id: string;
  name: string;
  unit: string;
  stock: number;
  default_price: number | null;
  aliases: string[];
}

interface ExtractedIncomeItem {
  id: string;
  raw_item_name: string;
  qty: number;
  unit_price: number;
  subtotal: number;
  product_id: string | null;
  matched_product_name: string | null;
  match_type: 'exact' | 'alias' | 'fuzzy' | 'none';
  score: number;
  is_unknown_product: boolean;
}

interface IncomeScanClientProps {
  initialProducts: ShopProductOption[];
}

export function IncomeScanClient({ initialProducts }: IncomeScanClientProps) {
  const router = useRouter();
  const [products, setProducts] = useState<ShopProductOption[]>(initialProducts);

  useEffect(() => {
    let active = true;

    async function syncProducts() {
      try {
        const res = await fetch('/api/products', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (!active || !Array.isArray(json.products)) return;
        const latest: ShopProductOption[] = json.products.map(
          (p: {
            id: string;
            name: string;
            unit?: string | null;
            stock?: number | string | null;
            default_price?: number | string | null;
            aliases?: unknown;
          }) => ({
            id: p.id,
            name: p.name,
            unit: p.unit || 'pcs',
            stock: Number(p.stock ?? 0),
            default_price:
              p.default_price !== null && p.default_price !== undefined
                ? Number(p.default_price)
                : null,
            aliases: Array.isArray(p.aliases) ? (p.aliases as string[]) : [],
          })
        );
        setProducts(latest);
      } catch {
        // Keep current product list if background sync fails
      }
    }

    void syncProducts();

    const handleFocus = () => {
      void syncProducts();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncProducts();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      active = false;
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);
  const [mode, setMode] = useState<'photo' | 'manual'>('photo');
  const [file, setFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);

  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [justExtracted, setJustExtracted] = useState(false);
  const reviewSectionRef = useRef<HTMLDivElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
    date: string;
    itemCount: number;
    subtotal: number;
    discount: number;
    extraFee: number;
    total: number;
    sourceMode: 'photo' | 'manual';
    stocks: Array<{ product_id: string; name: string; stock: number }>;
  } | null>(null);

  const [aiLogId, setAiLogId] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [rawText, setRawText] = useState<string>('');
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [extraFeeAmount, setExtraFeeAmount] = useState<number>(0);
  const [items, setItems] = useState<ExtractedIncomeItem[]>([]);
  const [formActive, setFormActive] = useState(false);
  const [aiOriginalJson, setAiOriginalJson] = useState<Record<string, unknown> | null>(
    null
  );
  const [zoom, setZoom] = useState(1);

  // Quick resolve modals
  const [createModalItem, setCreateModalItem] = useState<ExtractedIncomeItem | null>(
    null
  );
  const [newProdName, setNewProdName] = useState('');
  const [newProdUnit, setNewProdUnit] = useState('pcs');
  const [newProdStock, setNewProdStock] = useState('20');
  const [newProdPrice, setNewProdPrice] = useState('');

  const [aliasModalItem, setAliasModalItem] = useState<ExtractedIncomeItem | null>(
    null
  );
  const [aliasSearch, setAliasSearch] = useState('');
  const [selectedAliasProductId, setSelectedAliasProductId] = useState('');

  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0] ?? null;
    setFile(selected);
    setError(null);
    if (localPreview) URL.revokeObjectURL(localPreview);
    if (selected) {
      setLocalPreview(URL.createObjectURL(selected));
    } else {
      setLocalPreview(null);
    }
  }

  function handleStartManual() {
    setMode('manual');
    setError(null);
    setSuccessInfo(null);
    setImageUrl(null);
    setStorageWarning(null);
    setAiLogId(null);
    setAiOriginalJson(null);
    setDate(new Date().toISOString().slice(0, 10));
    setDiscountAmount(0);
    setExtraFeeAmount(0);
    const firstProd = products[0] ?? null;
    const defaultPrice = firstProd?.default_price ?? 0;
    setItems([
      {
        id: `manual-${Date.now()}`,
        raw_item_name: firstProd?.name ?? '',
        qty: 1,
        unit_price: defaultPrice,
        subtotal: defaultPrice,
        product_id: firstProd?.id ?? null,
        matched_product_name: firstProd?.name ?? null,
        match_type: firstProd ? 'exact' : 'none',
        score: firstProd ? 1 : 0,
        is_unknown_product: !firstProd,
      },
    ]);
    setFormActive(true);
  }

  async function handleExtract() {
    if (!file) {
      setError('Pilih foto buku catatan penjualan terlebih dahulu.');
      return;
    }

    setExtracting(true);
    setError(null);
    setSuccessInfo(null);
    const startedAt = Date.now();

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/agent/extract-income', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();

      if (!res.ok) {
        const errMsg = json.error ?? 'Gagal membaca foto buku penjualan.';
        setError(errMsg);
        setToast({
          id: Date.now(),
          variant: 'error',
          title: 'Pembacaan foto gagal',
          description: errMsg,
        });
        return;
      }

      setAiLogId(json.ai_log_id ?? null);
      setImageUrl(json.image_url ?? localPreview);
      setStorageWarning(json.storage_warning ?? null);
      setDate(json.date || new Date().toISOString().slice(0, 10));
      setRawText(json.raw_text ?? '');
      setDiscountAmount(0);
      setExtraFeeAmount(0);
      setZoom(1);

      const mappedItems: ExtractedIncomeItem[] = (json.items ?? []).map(
        (item: Omit<ExtractedIncomeItem, 'id'>, idx: number) => ({
          ...item,
          subtotal: Math.round((Number(item.qty) || 0) * (Number(item.unit_price) || 0)),
          id: `inc-${Date.now()}-${idx}`,
        })
      );
      setItems(mappedItems);
      setFormActive(true);
      setAiOriginalJson({
        date: json.date ?? null,
        raw_text: json.raw_text ?? '',
        total_amount: Number(json.total_amount ?? 0),
        items: (json.items ?? []).map((item: ExtractedIncomeItem) => ({
          raw_item_name: item.raw_item_name,
          qty: item.qty,
          unit_price: item.unit_price,
          subtotal: item.subtotal,
        })),
      });

      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      setToast({
        id: Date.now(),
        variant: 'success',
        title: `Berhasil membaca ${mappedItems.length} item penjualan`,
        description: `Rincian catatan siap diperiksa di bawah (${elapsedSec} detik).`,
      });

      setJustExtracted(true);
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setJustExtracted(false);
      }, 1800);

      window.requestAnimationFrame(() => {
        reviewSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    } catch {
      const errMsg = 'Gagal menghubungi server untuk membaca foto.';
      setError(errMsg);
      setToast({
        id: Date.now(),
        variant: 'error',
        title: 'Kendala jaringan',
        description: errMsg,
      });
    } finally {
      setExtracting(false);
    }
  }

  function updateItem(id: string, patch: Partial<ExtractedIncomeItem>) {
    setItems((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        next.subtotal = Math.round(
          (Number(next.qty) || 0) * (Number(next.unit_price) || 0)
        );
        return next;
      })
    );
  }

  function handleSelectProduct(itemId: string, selectedProductId: string) {
    const prod = products.find((p) => p.id === selectedProductId) ?? null;
    setItems((prev) =>
      prev.map((row) => {
        if (row.id !== itemId) return row;
        if (!prod) {
          return {
            ...row,
            product_id: null,
            matched_product_name: null,
            match_type: 'none' as const,
            is_unknown_product: true,
          };
        }
        const nextPrice =
          row.unit_price > 0
            ? row.unit_price
            : prod.default_price !== null
            ? prod.default_price
            : 0;
        const nextName = row.raw_item_name.trim() ? row.raw_item_name : prod.name;
        return {
          ...row,
          raw_item_name: nextName,
          product_id: prod.id,
          matched_product_name: prod.name,
          match_type: 'exact' as const,
          is_unknown_product: false,
          unit_price: nextPrice,
          subtotal: Math.round((Number(row.qty) || 0) * nextPrice),
        };
      })
    );
  }

  function addItemRow() {
    setItems((prev) => [
      ...prev,
      {
        id: `inc-new-${Date.now()}`,
        raw_item_name: '',
        qty: 1,
        unit_price: 0,
        subtotal: 0,
        product_id: null,
        matched_product_name: null,
        match_type: 'none',
        score: 0,
        is_unknown_product: true,
      },
    ]);
  }

  function removeItemRow(id: string) {
    setItems((prev) => prev.filter((row) => row.id !== id));
  }

  function openCreateModal(item: ExtractedIncomeItem) {
    setResolveError(null);
    setCreateModalItem(item);
    setNewProdName(item.raw_item_name);
    setNewProdUnit('pcs');
    setNewProdStock(String(Math.max(10, Number(item.qty) || 10)));
    setNewProdPrice(item.unit_price > 0 ? String(item.unit_price) : '');
  }

  function openAliasModal(item: ExtractedIncomeItem) {
    setResolveError(null);
    setAliasModalItem(item);
    setAliasSearch('');
    setSelectedAliasProductId(products[0]?.id ?? '');
  }

  async function handleQuickCreate(e: FormEvent) {
    e.preventDefault();
    if (!createModalItem) return;
    setResolving(true);
    setResolveError(null);

    try {
      const res = await fetch('/api/products/quick-resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'create',
          name: newProdName.trim(),
          unit: newProdUnit.trim() || 'pcs',
          stock: Number(newProdStock) || 0,
          default_price: newProdPrice ? Number(newProdPrice) : null,
          raw_item_name: createModalItem.raw_item_name || newProdName.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setResolveError(json.error ?? 'Gagal menambahkan produk jual baru.');
        return;
      }

      const created: ShopProductOption = {
        id: json.product.id,
        name: json.product.name,
        unit: json.product.unit || 'pcs',
        stock: Number(json.product.stock ?? 0),
        default_price:
          json.product.default_price !== null
            ? Number(json.product.default_price)
            : null,
        aliases: Array.isArray(json.product.aliases) ? json.product.aliases : [],
      };

      setProducts((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'id'))
      );
      setItems((prev) =>
        prev.map((row) => {
          if (row.id !== createModalItem.id) return row;
          const nextPrice =
            row.unit_price > 0
              ? row.unit_price
              : created.default_price ?? 0;
          return {
            ...row,
            product_id: created.id,
            matched_product_name: created.name,
            match_type: 'exact',
            is_unknown_product: false,
            unit_price: nextPrice,
            subtotal: Math.round((Number(row.qty) || 0) * nextPrice),
          };
        })
      );
      setCreateModalItem(null);
    } catch {
      setResolveError('Gagal menghubungi server.');
    } finally {
      setResolving(false);
    }
  }

  async function handleQuickAlias(e: FormEvent) {
    e.preventDefault();
    if (!aliasModalItem || !selectedAliasProductId) {
      setResolveError('Pilih produk jual tujuan terlebih dahulu.');
      return;
    }

    setResolving(true);
    setResolveError(null);
    try {
      const res = await fetch('/api/products/quick-resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'alias',
          product_id: selectedAliasProductId,
          raw_item_name: aliasModalItem.raw_item_name,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setResolveError(json.error ?? 'Gagal menyambungkan alias.');
        return;
      }

      const updated: ShopProductOption = {
        id: json.product.id,
        name: json.product.name,
        unit: json.product.unit || 'pcs',
        stock: Number(json.product.stock ?? 0),
        default_price:
          json.product.default_price !== null
            ? Number(json.product.default_price)
            : null,
        aliases: Array.isArray(json.product.aliases) ? json.product.aliases : [],
      };

      setProducts((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      setItems((prev) =>
        prev.map((row) => {
          if (row.id !== aliasModalItem.id) return row;
          const nextPrice =
            row.unit_price > 0
              ? row.unit_price
              : updated.default_price ?? 0;
          return {
            ...row,
            product_id: updated.id,
            matched_product_name: updated.name,
            match_type: 'alias',
            is_unknown_product: false,
            unit_price: nextPrice,
            subtotal: Math.round((Number(row.qty) || 0) * nextPrice),
          };
        })
      );
      setAliasModalItem(null);
    } catch {
      setResolveError('Gagal menghubungi server.');
    } finally {
      setResolving(false);
    }
  }

  async function handleCommit() {
    setError(null);
    setSuccessInfo(null);

    const validItems = items.filter(
      (i) => i.raw_item_name.trim().length > 0 && Number(i.qty) > 0
    );
    if (validItems.length === 0) {
      setError('Minimal harus ada satu baris barang terjual dengan jumlah lebih dari 0.');
      return;
    }

    const safeDiscount = Math.max(0, Number(discountAmount) || 0);
    const safeExtraFee = Math.max(0, Number(extraFeeAmount) || 0);
    const validSubtotal = validItems.reduce(
      (sum, item) => sum + Math.round(Number(item.qty) * Number(item.unit_price)),
      0
    );
    const finalTotal = validSubtotal - safeDiscount + safeExtraFee;

    if (finalTotal < 0) {
      setError('Total penjualan tidak boleh negatif. Kurangi nilai diskon terlebih dahulu.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/income/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ai_log_id: aiLogId,
          image_url: imageUrl,
          date,
          raw_text: rawText,
          discount_amount: safeDiscount,
          extra_fee_amount: safeExtraFee,
          total_amount: finalTotal,
          ai_original_json: aiOriginalJson,
          items: validItems.map((item) => {
            const sub = Math.round((Number(item.qty) || 1) * (Number(item.unit_price) || 0));
            return {
              product_id: item.product_id,
              raw_item_name: item.raw_item_name.trim(),
              qty: Number(item.qty) || 1,
              unit_price: Number(item.unit_price) || 0,
              subtotal: sub,
              is_unknown_product: item.is_unknown_product,
            };
          }),
        }),
      });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error ?? 'Gagal menyimpan catatan penjualan.');
        return;
      }

      const updatedStocks = (json.updated_stocks ?? []) as Array<{
        product_id: string;
        name: string;
        stock: number;
      }>;

      if (updatedStocks.length > 0) {
        const stockMap = new Map(
          updatedStocks.map((u) => [u.product_id, u.stock])
        );
        setProducts((prev) =>
          prev.map((p) =>
            stockMap.has(p.id)
              ? { ...p, stock: stockMap.get(p.id) ?? p.stock }
              : p
          )
        );
      }

      setSuccessInfo({
        message: `Catatan penjualan tanggal ${date} sebesar ${formatRupiah(
          finalTotal
        )} berhasil disimpan ke toko Anda.`,
        date,
        itemCount: validItems.length,
        subtotal: validSubtotal,
        discount: safeDiscount,
        extraFee: safeExtraFee,
        total: finalTotal,
        sourceMode: mode,
        stocks: updatedStocks,
      });

      setFile(null);
      if (localPreview) URL.revokeObjectURL(localPreview);
      setLocalPreview(null);
      setImageUrl(null);
      setStorageWarning(null);
      setItems([]);
      setDiscountAmount(0);
      setExtraFeeAmount(0);
      setFormActive(false);
      setAiOriginalJson(null);
      setAiLogId(null);
      router.refresh();
    } catch {
      setError('Gagal menghubungi server saat menyimpan penjualan.');
    } finally {
      setSaving(false);
    }
  }

  const subtotalSum = items.reduce(
    (sum, item) => sum + Math.round((Number(item.qty) || 0) * (Number(item.unit_price) || 0)),
    0
  );
  const computedTotal =
    subtotalSum - (Math.max(0, Number(discountAmount) || 0)) + (Math.max(0, Number(extraFeeAmount) || 0));
  const isTotalNegative = computedTotal < 0;

  const filteredProductsForAlias = products.filter((p) => {
    const q = aliasSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.aliases.some((a) => a.toLowerCase().includes(q))
    );
  });

  const productById = new Map(products.map((p) => [p.id, p]));
  const unmatchedItems = items.filter(
    (item) => !item.product_id || !productById.has(item.product_id)
  );

  return (
    <div className="space-y-6">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <div className="border-b border-border pb-5">
        <p className="eyebrow text-muted">Buku penjualan · Harian</p>
        <h1 className="mt-2 text-[32px] leading-[1.08] font-semibold text-ink sm:text-[38px]">
          Buku Penjualan Harian
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Pindai foto buku catatan penjualan harian atau catat secara manual. Setiap produk toko yang terjual otomatis mengurangi stok.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[6px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {successInfo && (
        <div
          role="status"
          className="space-y-3 rounded-[6px] border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-950"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div className="space-y-1.5">
              <p className="font-semibold">{successInfo.message}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-emerald-900 tabular-nums">
                <span>{successInfo.itemCount} item terjual</span>
                <span>Subtotal: {formatRupiah(successInfo.subtotal)}</span>
                {successInfo.discount > 0 && (
                  <span>Diskon: -{formatRupiah(successInfo.discount)}</span>
                )}
                {successInfo.extraFee > 0 && (
                  <span>Biaya Tambahan: +{formatRupiah(successInfo.extraFee)}</span>
                )}
                <span className="font-semibold">Total: {formatRupiah(successInfo.total)}</span>
              </div>
              {successInfo.stocks.length > 0 && (
                <p className="text-xs text-emerald-900">
                  Sisa stok terbaru:{' '}
                  {successInfo.stocks
                    .map((s) => `${s.name} (${s.stock})`)
                    .join(', ')}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-7">
            <Button size="sm" onClick={handleStartManual}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Catat Penjualan Lagi
            </Button>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-emerald-300 bg-surface px-3.5 text-xs font-medium text-[#1A1C18] hover:bg-emerald-100/50"
            >
              Lihat di Dasbor
            </Link>
            <Link
              href="/master"
              className="inline-flex min-h-11 items-center rounded-[4px] border border-emerald-300 bg-surface px-3.5 text-xs font-medium text-[#1A1C18] hover:bg-emerald-100/50"
            >
              Cek Stok Produk Jual
            </Link>
          </div>
        </div>
      )}

      <Card eyebrow="Langkah 1" title="Pilih Cara Pencatatan Penjualan">
        <div className="mb-5 flex flex-wrap gap-6 border-b border-border" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'photo'}
            onClick={() => setMode('photo')}
            className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-0.5 text-sm transition-colors ${
              mode === 'photo'
                ? 'border-accent font-semibold text-ink'
                : 'border-transparent font-medium text-muted hover:text-ink'
            }`}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            Pindai Foto Buku Penjualan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'manual'}
            onClick={handleStartManual}
            className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-0.5 text-sm transition-colors ${
              mode === 'manual'
                ? 'border-accent font-semibold text-ink'
                : 'border-transparent font-medium text-muted hover:text-ink'
            }`}
          >
            <PenLine className="h-4 w-4" aria-hidden="true" />
            Catat Penjualan Manual
          </button>
        </div>

        {mode === 'photo' && (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="income-file"
                className="mb-1.5 block text-sm font-medium text-[#1A1C18]"
              >
                Foto Buku Tulis atau Nota Penjualan Harian (JPEG, PNG, WEBP, maks. 8 MB)
              </label>
              <input
                id="income-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="block w-full rounded-[4px] border border-[#CFC6B3] bg-surface p-2.5 text-sm text-[#3F433A] file:mr-4 file:min-h-9 file:rounded-[4px] file:border-0 file:bg-[#EFE9DB] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[#1A1C18] hover:file:bg-[#DED7C7]"
              />
            </div>
            <Button onClick={handleExtract} loading={extracting}>
              {extracting ? 'Membaca catatan...' : 'Pindai Buku Penjualan'}
            </Button>
          </div>
        )}
      </Card>

      {storageWarning && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[6px] border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{storageWarning}</span>
        </div>
      )}

      {extracting && (
        <AiProgressPanel
          title="Sedang membaca foto catatan penjualan..."
          steps={[
            'Mengunggah foto ke layanan AI',
            'Membaca daftar produk, jumlah, dan harga',
            'Mencocokkan dengan katalog produk toko',
          ]}
        />
      )}

      {formActive && !extracting && (
        <div
          ref={reviewSectionRef}
          className={`scroll-mt-6 grid grid-cols-1 gap-6 rounded-[6px] transition-shadow duration-700 ${
            imageUrl ? 'lg:grid-cols-12' : ''
          } ${
            justExtracted
              ? 'ring-2 ring-[#1E4D3B]/45 ring-offset-2 ring-offset-[#F4EFE4]'
              : ''
          }`}
        >
          {imageUrl && (
            <div className="lg:col-span-5">
              <Card
                title="Foto Buku Penjualan"
                action={
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
                      }
                      aria-label="Perkecil foto"
                    >
                      <ZoomOut className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setZoom(1)}
                      aria-label="Kembalikan ukuran foto"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))
                      }
                      aria-label="Perbesar foto"
                    >
                      <ZoomIn className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                }
              >
                <div className="h-[440px] overflow-auto rounded-[4px] border border-[#DED7C7] bg-[#F9F5EC] p-2">
                  <div
                    style={{
                      transform: `scale(${zoom})`,
                      transformOrigin: 'top left',
                    }}
                    className="inline-block transition-transform"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl}
                      alt="Foto buku catatan penjualan harian"
                      width={800}
                      height={1000}
                      className="h-auto max-w-full rounded"
                    />
                  </div>
                </div>
                <p className="mt-2 text-xs text-[#5F6459]">
                  Perbesaran: {Math.round(zoom * 100)}%. Geser area foto untuk memeriksa tulisan.
                </p>
              </Card>
            </div>
          )}

          <div className={imageUrl ? 'lg:col-span-7' : ''}>
            <Card
              title="2. Rincian Barang Terjual"
              description="Pastikan produk terhubung ke daftar Produk Jual Toko agar stok otomatis berkurang saat disimpan."
            >
              <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="income-date"
                    className="mb-1 block text-xs font-semibold text-[#5F6459]"
                  >
                    Tanggal Penjualan
                  </label>
                  <input
                    id="income-date"
                    name="income_date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm"
                  />
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold text-[#5F6459]">
                    Total Penjualan (Otomatis)
                  </p>
                  <div className="flex min-h-11 items-center rounded-[4px] border border-[#DED7C7] bg-[#F9F5EC] px-3 text-sm font-bold text-[#1A1C18] tabular-nums">
                    {formatRupiah(computedTotal)}
                  </div>
                </div>
              </div>

              {unmatchedItems.length > 0 && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2.5 rounded-[6px] border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-semibold text-[#1A1C18]">
                      {unmatchedItems.length} barang belum terdaftar di katalog produk toko
                    </p>
                    <p className="text-xs text-amber-900">
                      Item yang belum terhubung:{' '}
                      <strong>
                        {unmatchedItems
                          .map((it) => it.raw_item_name.trim() || 'Tanpa nama')
                          .join(', ')}
                      </strong>
                      . Pilih produk dari dropdown atau klik{' '}
                      <strong>Jadikan Produk Jual Baru</strong> pada baris berwarna kuning agar stok ikut terpotong.
                    </p>
                  </div>
                </div>
              )}

              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel rincian barang terjual"
                className="overflow-x-auto"
              >
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EAE3D4] text-xs font-semibold text-[#5F6459]">
                      <th className="py-2 pr-2">Barang & Produk Jual Toko</th>
                      <th className="py-2 pr-2">Jumlah</th>
                      <th className="py-2 pr-2">Harga Jual</th>
                      <th className="py-2 pr-2">Subtotal</th>
                      <th className="py-2 text-right">Hapus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE9DB]">
                    {items.map((item) => {
                      const linkedProd = item.product_id
                        ? productById.get(item.product_id)
                        : undefined;
                      const stockShort =
                        linkedProd !== undefined &&
                        Number(item.qty) > linkedProd.stock;

                      return (
                        <tr
                          key={item.id}
                          className={`align-top ${
                            !linkedProd ? 'bg-amber-50/60' : ''
                          }`}
                        >
                          <td className="space-y-2 py-3 pr-2 pl-2">
                            <input
                              type="text"
                              aria-label="Nama barang di catatan"
                              placeholder="Nama barang terjual"
                              value={item.raw_item_name}
                              onChange={(e) =>
                                updateItem(item.id, { raw_item_name: e.target.value })
                              }
                              className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] bg-surface px-2.5 text-sm"
                            />
                            <select
                              aria-label="Hubungkan ke produk jual toko"
                              value={item.product_id ?? ''}
                              onChange={(e) =>
                                handleSelectProduct(item.id, e.target.value)
                              }
                              className={`min-h-11 w-full rounded-[4px] border bg-surface px-2.5 text-xs text-[#1A1C18] ${
                                !linkedProd
                                  ? 'border-amber-400 ring-1 ring-amber-200'
                                  : 'border-[#CFC6B3]'
                              }`}
                            >
                              <option value="">
                                -- Belum terhubung ke produk toko (stok tidak dipotong) --
                              </option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} (Stok: {p.stock} {p.unit}
                                  {p.default_price !== null
                                    ? ` | ${formatRupiah(p.default_price)}`
                                    : ''}
                                  )
                                </option>
                              ))}
                            </select>

                            {linkedProd ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant={stockShort ? 'amber' : 'green'}>
                                  Stok tersedia: {linkedProd.stock} {linkedProd.unit}
                                </Badge>
                                {stockShort && (
                                  <span className="text-xs text-amber-800">
                                    Jumlah melebihi sisa stok tercatat
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-1.5">
                                  <Badge variant="amber">
                                    Belum ada di katalog toko
                                  </Badge>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openCreateModal(item)}
                                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[4px] border border-[#1E4D3B] bg-[#1E4D3B] px-3 text-xs font-medium text-white hover:bg-[#173B2D]"
                                  >
                                    <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                                    Jadikan Produk Jual Baru
                                  </button>
                                  {products.length > 0 && item.raw_item_name.trim() && (
                                    <button
                                      type="button"
                                      onClick={() => openAliasModal(item)}
                                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[4px] border border-sky-700 bg-surface px-2.5 text-xs font-medium text-sky-800 hover:bg-sky-50"
                                    >
                                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      Simpan sebagai Alias
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-2">
                            <input
                              type="number"
                              min={0.01}
                              step="any"
                              aria-label="Jumlah terjual"
                              value={item.qty}
                              onChange={(e) =>
                                updateItem(item.id, { qty: Number(e.target.value) })
                              }
                              className="min-h-11 w-20 rounded-[4px] border border-[#CFC6B3] px-2.5 text-sm tabular-nums"
                            />
                          </td>
                          <td className="py-3 pr-2">
                            <input
                              type="number"
                              min={0}
                              aria-label="Harga jual satuan"
                              value={item.unit_price}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  unit_price: Number(e.target.value),
                                })
                              }
                              className="min-h-11 w-28 rounded-[4px] border border-[#CFC6B3] px-2.5 text-sm tabular-nums"
                            />
                          </td>
                          <td className="py-3 pr-2">
                            <div className="flex min-h-11 w-28 items-center rounded-[4px] border border-[#EAE3D4] bg-[#F9F5EC] px-2.5 text-sm font-medium text-[#1A1C18] tabular-nums">
                              {formatRupiah(Math.round((Number(item.qty) || 0) * (Number(item.unit_price) || 0)))}
                            </div>
                          </td>
                          <td className="py-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Hapus baris ${item.raw_item_name}`}
                              onClick={() => removeItemRow(item.id)}
                              className="text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 space-y-4 border-t border-[#EAE3D4] pt-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="income-discount"
                      className="mb-1 block text-xs font-semibold text-[#5F6459]"
                    >
                      Diskon (Rp)
                    </label>
                    <input
                      id="income-discount"
                      name="discount_amount"
                      type="number"
                      min={0}
                      value={discountAmount}
                      onChange={(e) =>
                        setDiscountAmount(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="income-extra-fee"
                      className="mb-1 block text-xs font-semibold text-[#5F6459]"
                    >
                      Biaya Tambahan (Rp)
                    </label>
                    <input
                      id="income-extra-fee"
                      name="extra_fee_amount"
                      type="number"
                      min={0}
                      value={extraFeeAmount}
                      onChange={(e) =>
                        setExtraFeeAmount(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 rounded-[4px] border border-[#DED7C7] bg-[#F9F5EC] px-4 py-3 text-sm">
                  <div className="flex items-center justify-between text-[#5F6459]">
                    <span>Subtotal Item</span>
                    <span className="font-medium text-[#1A1C18] tabular-nums">
                      {formatRupiah(subtotalSum)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#5F6459]">
                    <span>Diskon (-)</span>
                    <span className="font-medium text-red-700 tabular-nums">
                      -{formatRupiah(Math.max(0, Number(discountAmount) || 0))}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#5F6459]">
                    <span>Biaya Tambahan (+)</span>
                    <span className="font-medium text-[#1E4D3B] tabular-nums">
                      +{formatRupiah(Math.max(0, Number(extraFeeAmount) || 0))}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#DED7C7] pt-2 text-base font-bold text-[#1A1C18]">
                    <span>Total Penjualan</span>
                    <span className={`tabular-nums ${isTotalNegative ? 'text-red-700' : ''}`}>
                      {formatRupiah(computedTotal)}
                    </span>
                  </div>
                </div>

                {isTotalNegative && (
                  <p
                    role="alert"
                    className="rounded-[4px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                  >
                    Total penjualan tidak boleh negatif. Kurangi nilai diskon agar total minimal Rp 0.
                  </p>
                )}

                {unmatchedItems.length > 0 && (
                  <p
                    role="status"
                    className="rounded-[4px] border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-950"
                  >
                    Perhatian: <strong>{unmatchedItems.length} barang</strong> belum terhubung ke katalog toko. Jika langsung disimpan, stok barang tersebut tidak akan terpotong.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <Button variant="secondary" size="sm" onClick={addItemRow}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Tambah Baris Barang
                  </Button>
                  <Button
                    onClick={handleCommit}
                    loading={saving}
                    disabled={isTotalNegative}
                  >
                    Simpan Penjualan & Potong Stok
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Modal: Jadikan Produk Jual Baru */}
      <Modal
        open={Boolean(createModalItem)}
        onClose={() => setCreateModalItem(null)}
        title="Tambah ke Produk Jual Toko"
        description="Produk akan masuk ke daftar Stok & Produk Jual toko Anda dan otomatis dikurangi sesuai jumlah penjualan ini."
      >
        <form onSubmit={handleQuickCreate} className="space-y-4">
          {resolveError && (
            <p className="rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {resolveError}
            </p>
          )}
          <div>
            <label
              htmlFor="quick-prod-name"
              className="mb-1 block text-sm font-medium text-[#1A1C18]"
            >
              Nama Produk Jual
            </label>
            <input
              id="quick-prod-name"
              type="text"
              required
              value={newProdName}
              onChange={(e) => setNewProdName(e.target.value)}
              className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="quick-prod-stock"
                className="mb-1 block text-sm font-medium text-[#1A1C18]"
              >
                Stok Awal Sebelum Terjual
              </label>
              <input
                id="quick-prod-stock"
                type="number"
                step="any"
                required
                value={newProdStock}
                onChange={(e) => setNewProdStock(e.target.value)}
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="quick-prod-unit"
                className="mb-1 block text-sm font-medium text-[#1A1C18]"
              >
                Satuan Jual
              </label>
              <input
                id="quick-prod-unit"
                type="text"
                required
                value={newProdUnit}
                onChange={(e) => setNewProdUnit(e.target.value)}
                placeholder="pcs, porsi, bungkus"
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="quick-prod-price"
                className="mb-1 block text-sm font-medium text-[#1A1C18]"
              >
                Harga Jual (Rp)
              </label>
              <input
                id="quick-prod-price"
                type="number"
                min={0}
                value={newProdPrice}
                onChange={(e) => setNewProdPrice(e.target.value)}
                className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateModalItem(null)}>
              Batal
            </Button>
            <Button type="submit" loading={resolving}>
              Simpan Produk Jual
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Simpan sebagai Alias */}
      <Modal
        open={Boolean(aliasModalItem)}
        onClose={() => setAliasModalItem(null)}
        title="Simpan sebagai Alias Produk Jual"
        description={`Hubungkan tulisan "${aliasModalItem?.raw_item_name ?? ''}" ke produk jual yang sudah ada di toko Anda.`}
      >
        <form onSubmit={handleQuickAlias} className="space-y-4">
          {resolveError && (
            <p className="rounded-[4px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {resolveError}
            </p>
          )}
          <div>
            <label
              htmlFor="alias-search"
              className="mb-1 block text-sm font-medium text-[#1A1C18]"
            >
              Cari Produk Jual Toko
            </label>
            <input
              id="alias-search"
              type="text"
              value={aliasSearch}
              onChange={(e) => setAliasSearch(e.target.value)}
              placeholder="Ketik nama produk jual..."
              className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="alias-select"
              className="mb-1 block text-sm font-medium text-[#1A1C18]"
            >
              Pilih Produk Tujuan
            </label>
            <select
              id="alias-select"
              value={selectedAliasProductId}
              onChange={(e) => setSelectedAliasProductId(e.target.value)}
              className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] bg-surface px-3 text-sm"
            >
              <option value="">Pilih produk jual...</option>
              {filteredProductsForAlias.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Stok: {p.stock} {p.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setAliasModalItem(null)}>
              Batal
            </Button>
            <Button type="submit" loading={resolving}>
              Sambungkan Alias
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
