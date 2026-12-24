'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Minus,
  Pencil,
  Trash2,
  Search,
  Package,
  PackagePlus,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  History,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { findSimilarProducts, type SimilarProductMatch } from '@/lib/matcher';
import { STOCK_MOVEMENT_LABELS } from '@/lib/stock-movements';
import type { Product, StockMovement, StockMovementReason } from '@/lib/types';

interface MasterDataClientProps {
  initialProducts: Product[];
  migrationPending?: boolean;
}

type StockFilter = 'all' | 'low' | 'empty';
type SectionTab = 'products' | 'movements';

const MOVEMENT_PAGE_SIZE = 15;

function getReasonBadgeVariant(
  reason: StockMovementReason
): 'green' | 'blue' | 'amber' | 'red' | 'gray' {
  switch (reason) {
    case 'initial_stock':
      return 'blue';
    case 'manual_adjustment':
      return 'gray';
    case 'sale_deduction':
      return 'amber';
    case 'sale_edit_adjustment':
      return 'blue';
    case 'sale_delete_restore':
      return 'green';
    default:
      return 'gray';
  }
}

export function MasterDataClient({
  initialProducts,
  migrationPending = false,
}: MasterDataClientProps) {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>(initialProducts);

  useEffect(() => {
    let active = true;

    async function syncProducts() {
      try {
        const res = await fetch('/api/products', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (!active || !Array.isArray(json.products)) return;
        const latest: Product[] = (json.products as Product[]).map((p) => ({
          ...p,
          stock: Number(p.stock ?? 0),
          default_price:
            p.default_price !== null ? Number(p.default_price) : null,
        }));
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
  const [sectionTab, setSectionTab] = useState<SectionTab>('products');
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  // Stock movements state
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [movementTotal, setMovementTotal] = useState(0);
  const [movementPage, setMovementPage] = useState(1);
  const [movementProductId, setMovementProductId] = useState('');
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [movementError, setMovementError] = useState<string | null>(null);

  const fetchMovements = useCallback(
    async (targetProductId: string, targetPage: number) => {
      setLoadingMovements(true);
      setMovementError(null);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(MOVEMENT_PAGE_SIZE),
        });
        if (targetProductId) params.set('productId', targetProductId);
        const res = await fetch(`/api/stock-movements?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) {
          setMovementError(json.error ?? 'Gagal memuat riwayat mutasi stok.');
          return;
        }
        setMovements((json.items ?? []) as StockMovement[]);
        setMovementTotal(Number(json.totalCount ?? 0));
      } catch {
        setMovementError('Gagal menghubungi server saat memuat riwayat mutasi stok.');
      } finally {
        setLoadingMovements(false);
      }
    },
    []
  );

  // Add/Edit Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodUnit, setProdUnit] = useState('pcs');
  const [prodStock, setProdStock] = useState('0');
  const [prodPrice, setProdPrice] = useState('');
  const [prodAliasesText, setProdAliasesText] = useState('');
  const [duplicateConfirmTarget, setDuplicateConfirmTarget] =
    useState<SimilarProductMatch<Product> | null>(null);

  const similarMatches = useMemo(() => {
    if (editingProduct || prodName.trim().length < 2) return [];
    return findSimilarProducts(prodName, products, {
      threshold: 0.72,
      limit: 3,
    });
  }, [editingProduct, prodName, products]);

  // Restock / Adjust Stock modal state
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [stockMode, setStockMode] = useState<'add' | 'set'>('add');
  const [stockAmount, setStockAmount] = useState('');

  // Delete modal state
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);

  const [saving, setSaving] = useState(false);
  const [busyStockId, setBusyStockId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function openNewProduct() {
    setError(null);
    setDuplicateConfirmTarget(null);
    setEditingProduct(null);
    setProdName('');
    setProdUnit('pcs');
    setProdStock('0');
    setProdPrice('');
    setProdAliasesText('');
    setProductModalOpen(true);
  }

  function openEditProduct(p: Product) {
    setError(null);
    setDuplicateConfirmTarget(null);
    setEditingProduct(p);
    setProdName(p.name);
    setProdUnit(p.unit);
    setProdStock(String(p.stock ?? 0));
    setProdPrice(p.default_price !== null ? String(p.default_price) : '');
    setProdAliasesText((p.aliases ?? []).join(', '));
    setProductModalOpen(true);
  }

  function openStockModal(p: Product) {
    setError(null);
    setStockTarget(p);
    setStockMode('add');
    setStockAmount('');
  }

  async function handleQuickDelta(p: Product, delta: number) {
    setBusyStockId(p.id);
    setPageError(null);
    try {
      const res = await fetch(`/api/products/${p.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stock_delta: delta }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPageError(json.error ?? 'Gagal mengubah stok.');
        return;
      }
      const saved = json.product as Product;
      setProducts((prev) =>
        prev.map((item) =>
          item.id === saved.id
            ? { ...saved, stock: Number(saved.stock ?? 0) }
            : item
        )
      );
      router.refresh();
    } catch {
      setPageError('Gagal menghubungi server saat mengubah stok.');
    } finally {
      setBusyStockId(null);
    }
  }

  async function submitProduct(options?: {
    forceCreate?: boolean;
    mergeInto?: Product;
  }) {
    setSaving(true);
    setError(null);
    setNotice(null);

    const aliases = prodAliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedStock = Number(prodStock) || 0;
    const payload: Record<string, unknown> = {
      name: prodName.trim(),
      unit: prodUnit.trim() || 'pcs',
      stock: parsedStock,
      default_price: prodPrice.trim() ? Number(prodPrice) : null,
      aliases,
    };

    if (!editingProduct && options?.forceCreate) {
      payload.force_create = true;
    }
    if (!editingProduct && options?.mergeInto) {
      payload.merge_into_product_id = options.mergeInto.id;
    }

    try {
      const url = editingProduct
        ? `/api/products/${editingProduct.id}`
        : '/api/products';
      const method = editingProduct ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (
        res.status === 409 &&
        json.code === 'SIMILAR_PRODUCT_EXISTS' &&
        Array.isArray(json.matches) &&
        json.matches.length > 0
      ) {
        setDuplicateConfirmTarget(json.matches[0] as SimilarProductMatch<Product>);
        return;
      }

      if (!res.ok) {
        setError(json.error ?? 'Gagal menyimpan produk.');
        return;
      }

      const saved: Product = {
        ...(json.product as Product),
        stock: Number(json.product.stock ?? 0),
        default_price:
          json.product.default_price !== null
            ? Number(json.product.default_price)
            : null,
      };

      const isMerged = Boolean(json.merged);
      setProducts((prev) => {
        const existsInList = prev.some((p) => p.id === saved.id);
        const next =
          editingProduct || isMerged || existsInList
            ? prev.map((p) => (p.id === saved.id ? saved : p))
            : [...prev, saved];
        return next.sort((a, b) => a.name.localeCompare(b.name, 'id'));
      });
      setDuplicateConfirmTarget(null);
      setProductModalOpen(false);
      if (isMerged) {
        const added = Number(json.added_stock ?? parsedStock);
        setNotice(
          added !== 0
            ? `Stok "${saved.name}" ditambahkan ${added > 0 ? `+${added}` : added} ${saved.unit} (total sekarang: ${saved.stock} ${saved.unit}).`
            : `Produk "${saved.name}" diperbarui (stok: ${saved.stock} ${saved.unit}).`
        );
      } else {
        setNotice(
          editingProduct
            ? `Produk "${saved.name}" berhasil diperbarui.`
            : `Produk "${saved.name}" berhasil ditambahkan ke toko Anda.`
        );
      }
      router.refresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    if (!editingProduct && similarMatches.length > 0 && !duplicateConfirmTarget) {
      setError(null);
      setDuplicateConfirmTarget(similarMatches[0]);
      return;
    }
    await submitProduct();
  }

  async function handleSaveStockAdjust(e: FormEvent) {
    e.preventDefault();
    if (!stockTarget) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    const numericAmount = Number(stockAmount);
    if (Number.isNaN(numericAmount)) {
      setError('Masukkan angka stok yang benar.');
      setSaving(false);
      return;
    }

    const body =
      stockMode === 'add'
        ? { stock_delta: numericAmount }
        : { stock: numericAmount };

    try {
      const res = await fetch(`/api/products/${stockTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Gagal memperbarui stok.');
        return;
      }

      const saved: Product = {
        ...(json.product as Product),
        stock: Number(json.product.stock ?? 0),
      };
      setProducts((prev) =>
        prev.map((p) => (p.id === saved.id ? saved : p))
      );
      setStockTarget(null);
      setNotice(
        `Stok "${saved.name}" kini menjadi ${saved.stock} ${saved.unit}.`
      );
      router.refresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingProduct) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/products/${deletingProduct.id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Gagal menghapus produk.');
        return;
      }

      const deletedName = deletingProduct.name;
      setProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      setDeletingProduct(null);
      setNotice(`Produk "${deletedName}" telah dihapus dari toko.`);
      router.refresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  const normalizedQuery = query.trim().toLowerCase();
  const lowCount = products.filter((p) => p.stock > 0 && p.stock <= 5).length;
  const emptyCount = products.filter((p) => p.stock <= 0).length;

  const filteredProducts = products.filter((p) => {
    if (stockFilter === 'low' && !(p.stock > 0 && p.stock <= 5)) return false;
    if (stockFilter === 'empty' && !(p.stock <= 0)) return false;
    if (!normalizedQuery) return true;
    return (
      p.name.toLowerCase().includes(normalizedQuery) ||
      p.unit.toLowerCase().includes(normalizedQuery) ||
      (p.aliases ?? []).some((a) => a.toLowerCase().includes(normalizedQuery))
    );
  });

  return (
    <div className="space-y-6">
      {migrationPending && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Sebagian fitur stok dan produk sedang dalam pemeliharaan sistem. Tombol tambah dan ubah stok sementara dinonaktifkan. Silakan hubungi admin atau coba beberapa saat lagi.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
            Stok & Produk Jual Toko
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Kelola barang yang dijual di toko Anda beserta jumlah stok dan harga jualnya. Untuk bahan baku belanja, gunakan menu Bahan & Supplier.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Button onClick={openNewProduct} disabled={migrationPending}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Produk Jual
          </Button>
          {migrationPending && (
            <span className="text-xs text-amber-800">
              Sementara dinonaktifkan selama pemeliharaan
            </span>
          )}
        </div>
      </div>

      {/* Switcher: Daftar Produk Jual vs Riwayat Mutasi Stok */}
      <div
        className="inline-flex rounded-lg bg-[#E5E2DC]/60 p-1"
        role="tablist"
        aria-label="Bagian halaman stok dan produk"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'products'}
          onClick={() => setSectionTab('products')}
          className={`inline-flex min-h-11 items-center gap-2 rounded-md px-4 text-sm font-medium transition-colors ${
            sectionTab === 'products'
              ? 'bg-white text-[#1C1917] shadow-2xs'
              : 'text-[#57534E] hover:text-[#1C1917]'
          }`}
        >
          <Package className="h-4 w-4" aria-hidden="true" />
          Daftar Produk ({products.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === 'movements'}
          onClick={() => {
            setSectionTab('movements');
            void fetchMovements(movementProductId, movementPage);
          }}
          className={`inline-flex min-h-11 items-center gap-2 rounded-md px-4 text-sm font-medium transition-colors ${
            sectionTab === 'movements'
              ? 'bg-white text-[#1C1917] shadow-2xs'
              : 'text-[#57534E] hover:text-[#1C1917]'
          }`}
        >
          <History className="h-4 w-4" aria-hidden="true" />
          Riwayat Mutasi Stok
        </button>
      </div>

      {pageError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{pageError}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {sectionTab === 'products' ? (
      <Card>
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex flex-wrap gap-1 rounded-lg bg-[#F2F0EA] p-1"
            role="tablist"
            aria-label="Filter kondisi stok"
          >
            <button
              type="button"
              role="tab"
              aria-selected={stockFilter === 'all'}
              onClick={() => setStockFilter('all')}
              className={`min-h-11 rounded-md px-3.5 text-sm font-medium transition-colors ${stockFilter === 'all'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
            >
              Semua ({products.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stockFilter === 'low'}
              onClick={() => setStockFilter('low')}
              className={`min-h-11 rounded-md px-3.5 text-sm font-medium transition-colors ${stockFilter === 'low'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
            >
              Menipis ({lowCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stockFilter === 'empty'}
              onClick={() => setStockFilter('empty')}
              className={`min-h-11 rounded-md px-3.5 text-sm font-medium transition-colors ${stockFilter === 'empty'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
            >
              Habis ({emptyCount})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#78716C]"
              aria-hidden="true"
            />
            <input
              id="master-search-products"
              name="master_search_products"
              type="search"
              aria-label="Cari produk jual toko"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama produk atau alias..."
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white pr-3 pl-9 text-sm"
            />
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <EmptyState
            icon={<Package className="h-8 w-8" />}
            title={
              products.length === 0
                ? 'Belum ada produk jual di toko Anda'
                : 'Tidak ada produk yang cocok dengan filter'
            }
            description={
              products.length === 0
                ? 'Tambahkan produk yang Anda jual beserta stok awal dan harga jualnya agar pemindaian buku penjualan harian dapat langsung mencocokkan dan memotong stok.'
                : 'Ubah kata kunci pencarian atau pilih tab Semua untuk melihat seluruh produk.'
            }
            action={
              products.length === 0 ? (
                <Button onClick={openNewProduct} disabled={migrationPending}>
                  Tambah Produk Jual
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel stok dan produk jual toko"
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[740px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                  <th className="py-2.5 pr-4">Produk Jual & Alias Buku</th>
                  <th className="py-2.5 pr-4">Stok Saat Ini</th>
                  <th className="py-2.5 pr-4">Harga Jual</th>
                  <th className="py-2.5 pr-4">Penyesuaian Stok</th>
                  <th className="py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0EA]">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FAF9F6]">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#1C1917]">{p.name}</p>
                      {(p.aliases ?? []).length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {p.aliases.map((alias) => (
                            <Badge key={alias} variant="blue">
                              {alias}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1C1917] tabular-nums">
                          {p.stock} {p.unit}
                        </span>
                        {p.stock <= 0 ? (
                          <Badge variant="red">Habis</Badge>
                        ) : p.stock <= 5 ? (
                          <Badge variant="amber">Menipis</Badge>
                        ) : (
                          <Badge variant="green">Tersedia</Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-medium text-[#1C1917] tabular-nums">
                      {p.default_price !== null
                        ? `${formatRupiah(p.default_price)} / ${p.unit}`
                        : '-'}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={migrationPending || busyStockId === p.id}
                          onClick={() => handleQuickDelta(p, -1)}
                          aria-label={`Kurangi 1 stok ${p.name}`}
                          className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#D6D3CC] bg-white text-[#1C1917] hover:bg-[#F5F3EE] active:bg-[#ECE8E0] disabled:opacity-50"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={migrationPending || busyStockId === p.id}
                          onClick={() => handleQuickDelta(p, 1)}
                          aria-label={`Tambah 1 stok ${p.name}`}
                          className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#D6D3CC] bg-white text-[#1C1917] hover:bg-[#F5F3EE] active:bg-[#ECE8E0] disabled:opacity-50"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={migrationPending}
                          onClick={() => openStockModal(p)}
                        >
                          <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          Isi Stok
                        </Button>
                      </div>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditProduct(p)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Ubah
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-700 hover:bg-red-50"
                          onClick={() => {
                            setError(null);
                            setDeletingProduct(p);
                          }}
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
      </Card>
      ) : (
        <Card
          title="Riwayat Mutasi Stok"
          description="Catatan kronologis penambahan stok awal, penyesuaian manual, potongan penjualan, ubah penjualan, dan pengembalian stok."
          action={
            <div className="w-full sm:w-64">
              <label htmlFor="movement-product-filter" className="sr-only">
                Filter mutasi berdasarkan produk
              </label>
              <select
                id="movement-product-filter"
                name="movement_product_filter"
                value={movementProductId}
                onChange={(e) => {
                  const nextPid = e.target.value;
                  setMovementProductId(nextPid);
                  setMovementPage(1);
                  void fetchMovements(nextPid, 1);
                }}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white px-3 text-sm"
              >
                <option value="">Semua Produk</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          }
        >
          {movementError && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {movementError}
            </p>
          )}

          {loadingMovements ? (
            <div className="py-10 text-center text-sm text-[#57534E]" role="status">
              Memuat riwayat mutasi stok...
            </div>
          ) : movements.length === 0 ? (
            <EmptyState
              icon={<History className="h-8 w-8" />}
              title="Belum ada riwayat mutasi stok"
              description="Setiap penambahan produk dengan stok awal, penyesuaian stok manual, atau transaksi penjualan akan tercatat otomatis di sini."
            />
          ) : (
            <>
              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel riwayat mutasi stok"
                className="overflow-x-auto"
              >
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                      <th className="py-2.5 pr-4">Waktu</th>
                      <th className="py-2.5 pr-4">Produk</th>
                      <th className="py-2.5 pr-4">Jenis Mutasi</th>
                      <th className="py-2.5 pr-4">Perubahan</th>
                      <th className="py-2.5 pr-4">Stok Sebelum → Sesudah</th>
                      <th className="py-2.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F0EA]">
                    {movements.map((m) => {
                      const isPositive = m.change_amount > 0;
                      const label =
                        STOCK_MOVEMENT_LABELS[m.reason_type] ?? m.reason_type;
                      return (
                        <tr key={m.id} className="hover:bg-[#FAF9F6]">
                          <td className="py-3 pr-4 whitespace-nowrap text-xs text-[#57534E]">
                            {formatDateTime(m.created_at)}
                          </td>
                          <td className="py-3 pr-4 font-semibold text-[#1C1917]">
                            {m.product_name || 'Produk'}
                          </td>
                          <td className="py-3 pr-4">
                            <Badge variant={getReasonBadgeVariant(m.reason_type)}>
                              {label}
                            </Badge>
                          </td>
                          <td
                            className={`py-3 pr-4 font-semibold tabular-nums ${
                              isPositive ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {isPositive ? `+${m.change_amount}` : m.change_amount}{' '}
                            {m.product_unit || 'pcs'}
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap text-[#44403C] tabular-nums">
                            {m.stock_before} →{' '}
                            <strong className="text-[#1C1917]">{m.stock_after}</strong>{' '}
                            {m.product_unit || 'pcs'}
                          </td>
                          <td className="py-3 text-[#57534E]">{m.note || '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-col gap-3 border-t border-[#EFECE6] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-[#57534E] tabular-nums">
                  Halaman {movementPage} dari{' '}
                  {Math.max(1, Math.ceil(movementTotal / MOVEMENT_PAGE_SIZE))} (
                  {movementTotal} mutasi)
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={movementPage <= 1 || loadingMovements}
                    onClick={() => {
                      const nextPage = Math.max(1, movementPage - 1);
                      setMovementPage(nextPage);
                      void fetchMovements(movementProductId, nextPage);
                    }}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Sebelumnya
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={
                      movementPage >=
                        Math.max(1, Math.ceil(movementTotal / MOVEMENT_PAGE_SIZE)) ||
                      loadingMovements
                    }
                    onClick={() => {
                      const nextPage = movementPage + 1;
                      setMovementPage(nextPage);
                      void fetchMovements(movementProductId, nextPage);
                    }}
                  >
                    Berikutnya
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      )}

      {/* Tambah / Ubah Produk Jual Modal */}
      <Modal
        open={productModalOpen}
        onClose={() => {
          setProductModalOpen(false);
          setDuplicateConfirmTarget(null);
        }}
        title={
          duplicateConfirmTarget
            ? 'Produk Sama atau Mirip Ditemukan'
            : editingProduct
            ? 'Ubah Produk Jual'
            : 'Tambah Produk Jual Baru'
        }
        description={
          duplicateConfirmTarget
            ? 'Pilih apakah Anda ingin menambah stok ke produk lama atau tetap membuat produk baru.'
            : 'Produk ini digunakan sebagai daftar stok dan harga jual toko Anda.'
        }
      >
        {duplicateConfirmTarget ? (
          <div className="space-y-4">
            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}
              </p>
            )}
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <div className="space-y-1.5">
                  <p className="font-semibold text-[#1C1917]">
                    {duplicateConfirmTarget.match_type === 'exact'
                      ? `Produk "${duplicateConfirmTarget.product.name}" sudah ada di daftar toko Anda.`
                      : duplicateConfirmTarget.match_type === 'alias'
                      ? `Nama ini sudah terdaftar sebagai singkatan dari "${duplicateConfirmTarget.product.name}".`
                      : `Nama "${prodName.trim()}" mirip dengan produk "${duplicateConfirmTarget.product.name}".`}
                  </p>
                  <p className="text-amber-900">
                    Stok saat ini:{' '}
                    <strong className="tabular-nums">
                      {duplicateConfirmTarget.product.stock}{' '}
                      {duplicateConfirmTarget.product.unit}
                    </strong>
                    {duplicateConfirmTarget.product.default_price !== null
                      ? ` | Harga: ${formatRupiah(
                          duplicateConfirmTarget.product.default_price
                        )}`
                      : ''}
                  </p>
                  <p className="text-[#44403C]">
                    Jika digabung, stok akan menjadi{' '}
                    <strong className="tabular-nums text-[#0F766E]">
                      {duplicateConfirmTarget.product.stock} +{' '}
                      {Number(prodStock) || 0} ={' '}
                      {duplicateConfirmTarget.product.stock +
                        (Number(prodStock) || 0)}{' '}
                      {duplicateConfirmTarget.product.unit}
                    </strong>
                    .
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:flex-wrap sm:justify-end">
              <Button
                variant="ghost"
                disabled={saving}
                onClick={() => setDuplicateConfirmTarget(null)}
              >
                Kembali Ubah Nama
              </Button>
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => void submitProduct({ forceCreate: true })}
              >
                Tetap Buat Produk Baru
              </Button>
              <Button
                loading={saving}
                onClick={() =>
                  void submitProduct({
                    mergeInto: duplicateConfirmTarget.product,
                  })
                }
              >
                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                Tambah ke Stok Produk Ini
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveProduct} className="space-y-4">
            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}
              </p>
            )}
            <div>
              <label
                htmlFor="master-prod-name"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Nama Produk yang Dijual
              </label>
              <input
                id="master-prod-name"
                name="master_prod_name"
                type="text"
                required
                value={prodName}
                onChange={(e) => {
                  setProdName(e.target.value);
                  setDuplicateConfirmTarget(null);
                }}
                placeholder="Ketik nama produk jualan"
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
              />
              {!editingProduct && similarMatches.length > 0 && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
                >
                  <p className="flex items-center gap-1.5 font-semibold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {similarMatches[0].match_type === 'exact'
                      ? 'Produk dengan nama sama sudah ada:'
                      : 'Produk dengan nama mirip ditemukan:'}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {similarMatches.map((match) => (
                      <li
                        key={match.product.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/80 pt-1.5 first:border-t-0 first:pt-0"
                      >
                        <span className="text-[#1C1917]">
                          <strong>{match.product.name}</strong>{' '}
                          <span className="text-[#57534E] tabular-nums">
                            (stok: {match.product.stock} {match.product.unit})
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setDuplicateConfirmTarget(match)}
                          className="min-h-11 cursor-pointer rounded-md bg-white px-3 py-1.5 text-xs font-medium text-[#0F766E] ring-1 ring-amber-300 transition-colors hover:bg-amber-100"
                        >
                          Tambah ke stok ini
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="master-prod-stock"
                  className="mb-1 block text-sm font-medium text-[#1C1917]"
                >
                  Jumlah Stok
                </label>
                <input
                  id="master-prod-stock"
                  name="master_prod_stock"
                  type="number"
                  step="any"
                  required
                  value={prodStock}
                  onChange={(e) => setProdStock(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="master-prod-unit"
                  className="mb-1 block text-sm font-medium text-[#1C1917]"
                >
                  Satuan Jual
                </label>
                <input
                  id="master-prod-unit"
                  name="master_prod_unit"
                  type="text"
                  required
                  value={prodUnit}
                  onChange={(e) => setProdUnit(e.target.value)}
                  placeholder="pcs, porsi, bungkus"
                  className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="master-prod-price"
                  className="mb-1 block text-sm font-medium text-[#1C1917]"
                >
                  Harga Jual (Rp)
                </label>
                <input
                  id="master-prod-price"
                  name="master_prod_price"
                  type="number"
                  min={0}
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="Harga per satuan"
                  className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm tabular-nums"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="master-prod-aliases"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Singkatan / Nama Lain di Buku Penjualan (opsional, pisahkan koma)
              </label>
              <input
                id="master-prod-aliases"
                name="master_prod_aliases"
                type="text"
                value={prodAliasesText}
                onChange={(e) => setProdAliasesText(e.target.value)}
                placeholder="Ketik singkatan yang biasa ditulis di buku catatan"
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setProductModalOpen(false)}>
                Batal
              </Button>
              <Button type="submit" loading={saving}>
                Simpan Produk
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Isi / Sesuaikan Stok Modal */}
      <Modal
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title={stockTarget ? `Sesuaikan Stok: ${stockTarget.name}` : 'Sesuaikan Stok'}
        description={
          stockTarget
            ? `Stok saat ini: ${stockTarget.stock} ${stockTarget.unit}`
            : undefined
        }
      >
        <form onSubmit={handleSaveStockAdjust} className="space-y-4">
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          <div
            className="grid grid-cols-2 gap-1 rounded-lg bg-[#F2F0EA] p-1"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={stockMode === 'add'}
              onClick={() => setStockMode('add')}
              className={`min-h-11 rounded-md text-sm font-medium transition-colors ${stockMode === 'add'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
            >
              Tambah Stok Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stockMode === 'set'}
              onClick={() => setStockMode('set')}
              className={`min-h-11 rounded-md text-sm font-medium transition-colors ${stockMode === 'set'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
            >
              Atur Jumlah Akhir
            </button>
          </div>

          <div>
            <label
              htmlFor="adjust-stock-val"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              {stockMode === 'add'
                ? `Jumlah Tambahan (${stockTarget?.unit ?? 'pcs'})`
                : `Jumlah Stok Akhir (${stockTarget?.unit ?? 'pcs'})`}
            </label>
            <input
              id="adjust-stock-val"
              name="adjust_stock_val"
              type="number"
              step="any"
              required
              value={stockAmount}
              onChange={(e) => setStockAmount(e.target.value)}
              placeholder={
                stockMode === 'add'
                  ? 'Masukkan tambahan stok (gunakan minus untuk mengurangi)'
                  : 'Masukkan total stok fisik saat ini'
              }
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm tabular-nums"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setStockTarget(null)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Stok
            </Button>
          </div>
        </form>
      </Modal>

      {/* Konfirmasi Hapus Produk Modal */}
      <Modal
        open={Boolean(deletingProduct)}
        onClose={() => setDeletingProduct(null)}
        title="Hapus Produk Jual"
        description="Catatan penjualan lama tetap tersimpan meskipun produk ini dihapus."
      >
        {error && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <p className="text-sm text-[#44403C]">
          Yakin ingin menghapus produk{' '}
          <strong className="text-[#1C1917]">{deletingProduct?.name}</strong> dari
          daftar produk toko Anda?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeletingProduct(null)}>
            Batal
          </Button>
          <Button variant="danger" loading={saving} onClick={handleConfirmDelete}>
            Ya, Hapus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
