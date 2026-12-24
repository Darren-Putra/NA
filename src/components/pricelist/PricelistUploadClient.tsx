'use client';

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileText,
  Image as ImageIcon,
  PenLine,
  Plus,
  Pencil,
  Trash2,
  Search,
  Truck,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { AiProgressPanel } from '@/components/ui/AiProgressPanel';
import { Toast, type ToastMessage } from '@/components/ui/Toast';
import { formatDate, formatRupiah } from '@/lib/format';
import { normalize } from '@/lib/matcher';
import type { Store } from '@/lib/types';

export interface SavedMaterialEntry {
  id: string;
  store_id: string;
  store_name: string;
  raw_product_name: string;
  price: number;
  unit: string;
  is_price_anomaly: boolean;
  anomaly_note: string | null;
  recorded_at: string;
}

interface ExtractedStore {
  name: string;
  location: string;
  contact: string;
  matched_store_id: string | null;
  matched_store_name?: string | null;
  match_type: 'exact' | 'fuzzy' | 'none';
}

interface ExtractedPriceItem {
  id: string;
  raw_product_name: string;
  price: number;
  unit: string;
  has_history?: boolean;
  is_price_anomaly: boolean;
  anomaly_note: string | null;
  avg_price: number | null;
  edited?: boolean;
}

interface PricelistUploadClientProps {
  initialStores: Store[];
  initialEntries: SavedMaterialEntry[];
}

const EXAMPLE_PRICELIST_TEXT = `UD Berkah Jaya (Pasar Induk Kramat Jati, 0812-3456-7890)
Dada Ayam Fillet 1kg = 52.000
Tepung Terigu Segitiga 1kg = 13.500
Minyak Goreng 2 liter = 34.000
Bawang Putih Kating 1kg = 42.000
Kemasan Box Kraft 100 pcs = 65.000`;

export function PricelistUploadClient({
  initialStores,
  initialEntries,
}: PricelistUploadClientProps) {
  const router = useRouter();
  const [stores, setStores] = useState<Store[]>(initialStores);
  const [entries, setEntries] = useState<SavedMaterialEntry[]>(initialEntries);

  const [inputTab, setInputTab] = useState<'text' | 'image' | 'manual'>('text');
  const [textInput, setTextInput] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [justExtracted, setJustExtracted] = useState(false);
  const reviewSectionRef = useRef<HTMLDivElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const [aiLogId, setAiLogId] = useState<string | null>(null);
  const [draftStore, setDraftStore] = useState<ExtractedStore | null>(null);
  const [items, setItems] = useState<ExtractedPriceItem[]>([]);
  const [initialCount, setInitialCount] = useState(0);

  // Saved catalog tabs
  const [catalogTab, setCatalogTab] = useState<'cheapest' | 'history' | 'suppliers'>(
    'cheapest'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');

  // Edit entry modal
  const [editingEntry, setEditingEntry] = useState<SavedMaterialEntry | null>(null);
  const [editMatName, setEditMatName] = useState('');
  const [editMatPrice, setEditMatPrice] = useState('');
  const [editMatUnit, setEditMatUnit] = useState('');
  const [editMatStoreId, setEditMatStoreId] = useState('');

  // Supplier modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Store | null>(null);
  const [supName, setSupName] = useState('');
  const [supLocation, setSupLocation] = useState('');
  const [supContact, setSupContact] = useState('');

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'entry' | 'supplier';
    id: string;
    label: string;
  } | null>(null);
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0] ?? null;
    setFile(selected);
    setError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    if (selected) {
      setPreviewUrl(URL.createObjectURL(selected));
    } else {
      setPreviewUrl(null);
    }
  }

  function handleStartManualInput() {
    setInputTab('manual');
    setError(null);
    setSuccess(null);
    const firstStore = stores[0] ?? null;
    setAiLogId(null);
    setDraftStore({
      name: firstStore?.name ?? '',
      location: firstStore?.location ?? '',
      contact: firstStore?.contact ?? '',
      matched_store_id: firstStore?.id ?? null,
      matched_store_name: firstStore?.name ?? null,
      match_type: firstStore ? 'exact' : 'none',
    });
    setItems([
      {
        id: `manual-${Date.now()}`,
        raw_product_name: '',
        price: 0,
        unit: 'kg',
        is_price_anomaly: false,
        anomaly_note: null,
        avg_price: null,
        edited: true,
      },
    ]);
    setInitialCount(0);
  }

  async function handleExtract() {
    setError(null);
    setSuccess(null);

    if (inputTab === 'text' && !textInput.trim()) {
      setError('Tempel teks daftar harga bahan terlebih dahulu.');
      return;
    }
    if (inputTab === 'image' && !file) {
      setError('Pilih foto daftar harga bahan terlebih dahulu.');
      return;
    }

    setExtracting(true);
    const startedAt = Date.now();
    try {
      const formData = new FormData();
      if (inputTab === 'text') {
        formData.append('text', textInput.trim());
      } else if (file) {
        formData.append('file', file);
      }

      const res = await fetch('/api/agent/extract-pricelist', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();

      if (!res.ok) {
        const errMsg = json.error ?? 'Gagal membaca daftar harga bahan.';
        setError(errMsg);
        setToast({
          id: Date.now(),
          variant: 'error',
          title: 'Pembacaan daftar harga gagal',
          description: errMsg,
        });
        return;
      }

      setAiLogId(json.ai_log_id ?? null);
      const supplierName = json.store?.name ?? '';
      setDraftStore({
        name: supplierName,
        location: json.store?.location ?? '',
        contact: json.store?.contact ?? '',
        matched_store_id: json.store?.matched_store_id ?? null,
        matched_store_name: json.store?.matched_store_name ?? null,
        match_type: json.store?.match_type ?? 'none',
      });

      const mappedItems: ExtractedPriceItem[] = (json.items ?? []).map(
        (item: Omit<ExtractedPriceItem, 'id' | 'edited'>, idx: number) => ({
          ...item,
          id: `row-${Date.now()}-${idx}`,
          edited: false,
        })
      );
      setItems(mappedItems);
      setInitialCount(mappedItems.length);

      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      setToast({
        id: Date.now(),
        variant: 'success',
        title: `Berhasil membaca ${mappedItems.length} item daftar harga`,
        description: supplierName
          ? `Supplier ${supplierName} siap diperiksa (${elapsedSec} detik).`
          : `Hasil ekstraksi siap diperiksa di bawah (${elapsedSec} detik).`,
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
      const errMsg = 'Terjadi kendala jaringan saat membaca daftar harga.';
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

  function updateItem(id: string, patch: Partial<ExtractedPriceItem>) {
    setItems((prev) =>
      prev.map((row) =>
        row.id === id ? { ...row, ...patch, edited: true } : row
      )
    );
  }

  function addItemRow() {
    setItems((prev) => [
      ...prev,
      {
        id: `new-${Date.now()}`,
        raw_product_name: '',
        price: 0,
        unit: 'kg',
        is_price_anomaly: false,
        anomaly_note: null,
        avg_price: null,
        edited: true,
      },
    ]);
  }

  function removeItemRow(id: string) {
    setItems((prev) => prev.filter((row) => row.id !== id));
  }

  async function handleCommit() {
    if (!draftStore) return;
    setError(null);
    setSuccess(null);

    if (!draftStore.name.trim()) {
      setError('Nama supplier wajib diisi sebelum menyimpan.');
      return;
    }

    const validItems = items.filter((i) => i.raw_product_name.trim().length > 0);
    if (validItems.length === 0) {
      setError('Minimal harus ada satu baris bahan yang diisi.');
      return;
    }

    const editedRows = validItems.filter((i) => i.edited).length;
    const removedRows = Math.max(0, initialCount - validItems.length);
    const editedCount = editedRows + removedRows;

    setSaving(true);
    try {
      const res = await fetch('/api/pricelist/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ai_log_id: aiLogId,
          edited_count: editedCount,
          store: {
            id: draftStore.matched_store_id,
            name: draftStore.name.trim(),
            location: draftStore.location.trim() || null,
            contact: draftStore.contact.trim() || null,
          },
          items: validItems.map((item) => ({
            raw_product_name: item.raw_product_name.trim(),
            price: Number(item.price) || 0,
            unit: item.unit.trim() || 'pcs',
            is_price_anomaly: item.is_price_anomaly,
            anomaly_note: item.anomaly_note,
          })),
        }),
      });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error ?? 'Gagal menyimpan daftar harga bahan.');
        return;
      }

      const savedStore = json.store as {
        id: string;
        name: string;
        location: string | null;
        contact: string | null;
      } | null;

      if (savedStore) {
        setStores((prev) => {
          const exists = prev.some((s) => s.id === savedStore.id);
          if (exists) return prev;
          return [
            ...prev,
            {
              ...savedStore,
              owner_id: null,
              created_at: new Date().toISOString(),
            },
          ].sort((a, b) => a.name.localeCompare(b.name, 'id'));
        });
      }

      const newEntries: SavedMaterialEntry[] = (json.entries ?? []).map(
        (e: Omit<SavedMaterialEntry, 'store_name'>) => ({
          ...e,
          price: Number(e.price ?? 0),
          unit: e.unit || 'pcs',
          store_name: savedStore?.name ?? draftStore.name.trim(),
        })
      );

      if (newEntries.length > 0) {
        setEntries((prev) => [...newEntries, ...prev]);
      }

      setSuccess(
        `Berhasil menyimpan ${json.inserted} harga bahan dari supplier "${draftStore.name.trim()}". Data langsung tampil pada tabel perbandingan di bawah.`
      );
      setCatalogTab('cheapest');
      setTextInput('');
      setFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setDraftStore(null);
      setItems([]);
      setAiLogId(null);
      setInitialCount(0);
      router.refresh();
    } catch {
      setError('Gagal menghubungi server saat menyimpan data.');
    } finally {
      setSaving(false);
    }
  }

  // Hitung perbandingan harga termurah langsung dari daftar entries
  const cheapestRows = useMemo(() => {
    const grouped = new Map<
      string,
      {
        materialName: string;
        unit: string;
        cheapestSupplier: string;
        cheapestPrice: number;
        highestPrice: number;
        suppliers: Set<string>;
        lastUpdated: string;
      }
    >();

    for (const row of entries) {
      const cleanName = row.raw_product_name.trim();
      if (!cleanName) continue;
      const cleanUnit = (row.unit || 'pcs').trim();
      const key = `${normalize(cleanName)}::${normalize(cleanUnit)}`;

      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          materialName: cleanName,
          unit: cleanUnit,
          cheapestSupplier: row.store_name,
          cheapestPrice: row.price,
          highestPrice: row.price,
          suppliers: new Set([row.store_id]),
          lastUpdated: row.recorded_at,
        });
      } else {
        existing.suppliers.add(row.store_id);
        if (row.price < existing.cheapestPrice) {
          existing.cheapestPrice = row.price;
          existing.cheapestSupplier = row.store_name;
        }
        if (row.price > existing.highestPrice) {
          existing.highestPrice = row.price;
        }
        if (row.recorded_at > existing.lastUpdated) {
          existing.lastUpdated = row.recorded_at;
        }
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return Array.from(grouped.entries())
      .map(([key, val]) => ({
        key,
        ...val,
        supplierCount: val.suppliers.size,
      }))
      .filter((r) => {
        if (!q) return true;
        return (
          r.materialName.toLowerCase().includes(q) ||
          r.cheapestSupplier.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.materialName.localeCompare(b.materialName, 'id'));
  }, [entries, searchQuery]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (supplierFilter && e.store_id !== supplierFilter) return false;
      if (!q) return true;
      return (
        e.raw_product_name.toLowerCase().includes(q) ||
        e.store_name.toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery, supplierFilter]);

  const filteredStores = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stores.filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.location ?? '').toLowerCase().includes(q) ||
        (s.contact ?? '').toLowerCase().includes(q)
      );
    });
  }, [stores, searchQuery]);

  function openEditEntry(entry: SavedMaterialEntry) {
    setModalError(null);
    setEditingEntry(entry);
    setEditMatName(entry.raw_product_name);
    setEditMatPrice(String(entry.price));
    setEditMatUnit(entry.unit);
    setEditMatStoreId(entry.store_id);
  }

  async function handleSaveEntryEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingEntry) return;
    setModalSaving(true);
    setModalError(null);

    try {
      const res = await fetch(`/api/price-entries/${editingEntry.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          store_id: editMatStoreId,
          raw_product_name: editMatName.trim(),
          price: Number(editMatPrice) || 0,
          unit: editMatUnit.trim() || 'pcs',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error ?? 'Gagal memperbarui harga bahan.');
        return;
      }

      const targetStoreName =
        stores.find((s) => s.id === editMatStoreId)?.name ?? editingEntry.store_name;

      setEntries((prev) =>
        prev.map((row) =>
          row.id === editingEntry.id
            ? {
                ...row,
                store_id: editMatStoreId,
                store_name: targetStoreName,
                raw_product_name: editMatName.trim(),
                price: Number(editMatPrice) || 0,
                unit: editMatUnit.trim() || 'pcs',
              }
            : row
        )
      );
      setEditingEntry(null);
      router.refresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setModalSaving(false);
    }
  }

  function openNewSupplier() {
    setModalError(null);
    setEditingSupplier(null);
    setSupName('');
    setSupLocation('');
    setSupContact('');
    setSupplierModalOpen(true);
  }

  function openEditSupplier(s: Store) {
    setModalError(null);
    setEditingSupplier(s);
    setSupName(s.name);
    setSupLocation(s.location ?? '');
    setSupContact(s.contact ?? '');
    setSupplierModalOpen(true);
  }

  async function handleSaveSupplier(e: FormEvent) {
    e.preventDefault();
    setModalSaving(true);
    setModalError(null);

    const url = editingSupplier
      ? `/api/stores/${editingSupplier.id}`
      : '/api/stores';
    const method = editingSupplier ? 'PATCH' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: supName.trim(),
          location: supLocation.trim() || null,
          contact: supContact.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error ?? 'Gagal menyimpan supplier.');
        return;
      }

      const saved = json.store as Store;
      setStores((prev) => {
        const next = editingSupplier
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [...prev, saved];
        return next.sort((a, b) => a.name.localeCompare(b.name, 'id'));
      });
      if (editingSupplier) {
        setEntries((prev) =>
          prev.map((row) =>
            row.store_id === saved.id ? { ...row, store_name: saved.name } : row
          )
        );
      }
      setSupplierModalOpen(false);
      router.refresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setModalSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setModalSaving(true);
    setModalError(null);

    const url =
      deleteTarget.kind === 'entry'
        ? `/api/price-entries/${deleteTarget.id}`
        : `/api/stores/${deleteTarget.id}`;

    try {
      const res = await fetch(url, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error ?? 'Gagal menghapus data.');
        return;
      }

      if (deleteTarget.kind === 'entry') {
        setEntries((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      } else {
        setStores((prev) => prev.filter((s) => s.id !== deleteTarget.id));
        setEntries((prev) => prev.filter((e) => e.store_id !== deleteTarget.id));
      }

      setDeleteTarget(null);
      router.refresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setModalSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
          Harga Beli Bahan Baku & Supplier
        </h1>
        <p className="mt-1 text-sm text-[#57534E]">
          Catat harga belanja bahan mentah dan kebutuhan toko dari berbagai supplier untuk membandingkan harga modal termurah. Data ini terpisah dari stok produk yang Anda jual.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      <Card title="1. Tambah Daftar Harga Bahan dari Supplier">
        <div
          className="mb-4 flex flex-wrap gap-1.5 rounded-lg bg-[#F2F0EA] p-1"
          role="tablist"
          aria-label="Metode input harga bahan"
        >
          <button
            type="button"
            role="tab"
            aria-selected={inputTab === 'text'}
            onClick={() => {
              setInputTab('text');
              setError(null);
              setSuccess(null);
            }}
            className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors ${
              inputTab === 'text'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            Tempel Teks Pesan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inputTab === 'image'}
            onClick={() => {
              setInputTab('image');
              setError(null);
              setSuccess(null);
            }}
            className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors ${
              inputTab === 'image'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
            Unggah Foto Nota / Daftar Harga
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inputTab === 'manual'}
            onClick={handleStartManualInput}
            className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors ${
              inputTab === 'manual'
                ? 'bg-white text-[#1C1917] shadow-2xs'
                : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            <PenLine className="h-4 w-4" aria-hidden="true" />
            Ketik Manual
          </button>
        </div>

        {inputTab === 'text' && (
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="pricelist-text"
                className="block text-sm font-medium text-[#1C1917]"
              >
                Teks Daftar Harga Supplier
              </label>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setTextInput(EXAMPLE_PRICELIST_TEXT);
                  setError(null);
                  setSuccess(null);
                }}
              >
                Gunakan Contoh Teks
              </Button>
            </div>
            <textarea
              id="pricelist-text"
              name="pricelist_text"
              rows={6}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={
                'Tempel daftar harga dari supplier bahan baku Anda, misalnya:\nNama Supplier (Lokasi, Kontak)\nDada Ayam 1kg = 52.000\nTepung Roti 1kg = 24.000'
              }
              className="w-full rounded-lg border border-[#D6D3CC] bg-white p-3.5 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#0F766E] focus:outline-none"
            />
            <div className="mt-4">
              <Button onClick={handleExtract} loading={extracting}>
                {extracting ? 'Membaca daftar harga...' : 'Baca Daftar Harga'}
              </Button>
            </div>
          </div>
        )}

        {inputTab === 'image' && (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="pricelist-file"
                className="mb-1.5 block text-sm font-medium text-[#1C1917]"
              >
                Foto Nota Belanja atau Daftar Harga Supplier (JPEG, PNG, WEBP, maks. 8 MB)
              </label>
              <input
                id="pricelist-file"
                name="pricelist_file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="block w-full rounded-lg border border-[#D6D3CC] bg-white p-2.5 text-sm text-[#44403C] file:mr-4 file:min-h-9 file:rounded-md file:border-0 file:bg-[#F2F0EA] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[#1C1917] hover:file:bg-[#E5E2DC]"
              />
            </div>

            {previewUrl && (
              <div className="overflow-hidden rounded-lg border border-[#E5E2DC] bg-[#FAF9F6] p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Pratinjau foto daftar harga bahan"
                  width={640}
                  height={480}
                  className="max-h-72 w-auto rounded-md object-contain"
                />
              </div>
            )}

            <div>
              <Button onClick={handleExtract} loading={extracting}>
                {extracting ? 'Membaca foto harga...' : 'Baca Foto Daftar Harga'}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {extracting && (
        <AiProgressPanel
          title="Sedang membaca daftar harga bahan..."
          steps={[
            'Mengirim data ke layanan AI',
            'Membaca nama bahan, harga, dan satuan',
            'Mencocokkan dengan daftar supplier',
          ]}
        />
      )}

      {draftStore && !extracting && (
        <div
          ref={reviewSectionRef}
          className={`scroll-mt-6 rounded-xl transition-shadow duration-700 ${
            justExtracted ? 'ring-2 ring-[#0F766E]/45 ring-offset-2 ring-offset-[#F7F6F2]' : ''
          }`}
        >
        <Card
          title="2. Periksa & Simpan Harga Bahan"
          description="Periksa informasi supplier dan rincian harga beli bahan sebelum disimpan."
          action={
            draftStore.matched_store_id ? (
              <Badge variant="green">
                Supplier terdaftar: {draftStore.matched_store_name || draftStore.name}
              </Badge>
            ) : (
              <Badge variant="blue">Supplier baru</Badge>
            )
          }
        >
          {stores.length > 0 && (
            <div className="mb-4">
              <label
                htmlFor="pick-existing-supplier"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                Pilih dari Supplier Anda yang Sudah Ada (opsional)
              </label>
              <select
                id="pick-existing-supplier"
                name="pick_existing_supplier"
                value={draftStore.matched_store_id ?? ''}
                onChange={(e) => {
                  const sid = e.target.value || null;
                  const found = stores.find((s) => s.id === sid);
                  if (found) {
                    setDraftStore({
                      name: found.name,
                      location: found.location ?? '',
                      contact: found.contact ?? '',
                      matched_store_id: found.id,
                      matched_store_name: found.name,
                      match_type: 'exact',
                    });
                  } else {
                    setDraftStore((prev) =>
                      prev
                        ? {
                            ...prev,
                            matched_store_id: null,
                            matched_store_name: null,
                            match_type: 'none',
                          }
                        : prev
                    );
                  }
                }}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white px-3 text-sm sm:max-w-md"
              >
                <option value="">-- Simpan sebagai supplier baru sesuai nama di bawah --</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.location ? ` (${s.location})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="store-name"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                Nama Supplier
              </label>
              <input
                id="store-name"
                name="store_name"
                type="text"
                value={draftStore.name}
                onChange={(e) =>
                  setDraftStore((prev) =>
                    prev ? { ...prev, name: e.target.value } : prev
                  )
                }
                placeholder="Nama tempat belanja bahan"
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="store-location"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                Lokasi
              </label>
              <input
                id="store-location"
                name="store_location"
                type="text"
                value={draftStore.location}
                onChange={(e) =>
                  setDraftStore((prev) =>
                    prev ? { ...prev, location: e.target.value } : prev
                  )
                }
                placeholder="Alamat atau pasar"
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="store-contact"
                className="mb-1 block text-xs font-semibold text-[#57534E]"
              >
                Kontak
              </label>
              <input
                id="store-contact"
                name="store_contact"
                type="text"
                value={draftStore.contact}
                onChange={(e) =>
                  setDraftStore((prev) =>
                    prev ? { ...prev, contact: e.target.value } : prev
                  )
                }
                placeholder="Nomor telepon / WA"
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
              />
            </div>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel verifikasi daftar harga bahan"
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                  <th className="py-2.5 pr-3">Nama Bahan Baku / Kebutuhan</th>
                  <th className="py-2.5 pr-3">Harga Beli (Rp)</th>
                  <th className="py-2.5 pr-3">Satuan</th>
                  <th className="py-2.5 pr-3">Catatan Riwayat</th>
                  <th className="py-2.5 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0EA]">
                {items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="py-2.5 pr-3">
                      <input
                        id={`pricelist-item-name-${item.id}`}
                        name={`pricelist_item_name_${item.id}`}
                        type="text"
                        aria-label="Nama bahan baku"
                        placeholder="Contoh: Dada Ayam, Tepung, Kemasan"
                        value={item.raw_product_name}
                        onChange={(e) =>
                          updateItem(item.id, { raw_product_name: e.target.value })
                        }
                        className="min-h-11 w-full rounded-md border border-[#D6D3CC] px-2.5 text-sm"
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        id={`pricelist-item-price-${item.id}`}
                        name={`pricelist_item_price_${item.id}`}
                        type="number"
                        min={0}
                        aria-label="Harga beli bahan"
                        value={item.price}
                        onChange={(e) =>
                          updateItem(item.id, { price: Number(e.target.value) })
                        }
                        className="min-h-11 w-36 rounded-md border border-[#D6D3CC] px-2.5 text-sm tabular-nums"
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        id={`pricelist-item-unit-${item.id}`}
                        name={`pricelist_item_unit_${item.id}`}
                        type="text"
                        aria-label="Satuan bahan"
                        value={item.unit}
                        onChange={(e) =>
                          updateItem(item.id, { unit: e.target.value })
                        }
                        className="min-h-11 w-24 rounded-md border border-[#D6D3CC] px-2.5 text-sm"
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-col items-start gap-1 pt-1.5">
                        {item.avg_price !== null ? (
                          <span className="text-xs text-[#57534E]">
                            Rata-rata sebelumnya: {formatRupiah(item.avg_price)}
                          </span>
                        ) : (
                          <Badge variant="gray">Bahan baru dicatat</Badge>
                        )}
                        {item.is_price_anomaly && (
                          <Badge
                            variant="amber"
                            title={item.anomaly_note ?? undefined}
                            className="gap-1"
                          >
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            {item.anomaly_note || 'Berubah jauh dari rata-rata'}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Hapus baris ${item.raw_product_name}`}
                        onClick={() => removeItemRow(item.id)}
                        className="text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE6] pt-4">
            <Button variant="secondary" size="sm" onClick={addItemRow}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Baris Bahan
            </Button>
            <Button onClick={handleCommit} loading={saving}>
              Simpan Harga Bahan
            </Button>
          </div>
        </Card>
        </div>
      )}

      {/* Katalog Tersimpan: Perbandingan Bahan Termurah, Riwayat, & Daftar Supplier */}
      <Card
        title="Daftar Harga Bahan & Supplier Tersimpan"
        description="Seluruh harga bahan baku yang pernah Anda simpan otomatis dikelompokkan di sini."
        action={
          catalogTab === 'suppliers' ? (
            <Button size="sm" onClick={openNewSupplier}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Supplier
            </Button>
          ) : undefined
        }
      >
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap gap-1 rounded-lg bg-[#F2F0EA] p-1"
            role="tablist"
            aria-label="Tampilan data harga bahan"
          >
            <button
              type="button"
              role="tab"
              aria-selected={catalogTab === 'cheapest'}
              onClick={() => {
                setCatalogTab('cheapest');
                setError(null);
                setSuccess(null);
              }}
              className={`min-h-11 rounded-md px-3.5 text-sm font-medium transition-colors ${
                catalogTab === 'cheapest'
                  ? 'bg-white text-[#1C1917] shadow-2xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Perbandingan Termurah ({cheapestRows.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={catalogTab === 'history'}
              onClick={() => {
                setCatalogTab('history');
                setError(null);
                setSuccess(null);
              }}
              className={`min-h-11 rounded-md px-3.5 text-sm font-medium transition-colors ${
                catalogTab === 'history'
                  ? 'bg-white text-[#1C1917] shadow-2xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Semua Catatan ({entries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={catalogTab === 'suppliers'}
              onClick={() => {
                setCatalogTab('suppliers');
                setError(null);
                setSuccess(null);
              }}
              className={`min-h-11 rounded-md px-3.5 text-sm font-medium transition-colors ${
                catalogTab === 'suppliers'
                  ? 'bg-white text-[#1C1917] shadow-2xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Supplier Saya ({stores.length})
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {catalogTab === 'history' && stores.length > 0 && (
              <select
                id="pricelist-supplier-filter"
                name="pricelist_supplier_filter"
                aria-label="Filter berdasarkan supplier"
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                className="min-h-11 rounded-lg border border-[#D6D3CC] bg-white px-3 text-sm"
              >
                <option value="">Semua Supplier</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#78716C]"
                aria-hidden="true"
              />
              <input
                id="pricelist-search"
                name="pricelist_search"
                type="search"
                aria-label="Cari bahan atau supplier"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari bahan atau supplier..."
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white pr-3 pl-9 text-sm"
              />
            </div>
          </div>
        </div>

        {catalogTab === 'cheapest' && (
          cheapestRows.length === 0 ? (
            <EmptyState
              icon={<Truck className="h-8 w-8" />}
              title="Belum ada harga bahan tersimpan"
              description="Gunakan formulir di atas untuk menempel daftar harga atau mencatat harga belanja bahan baku pertama Anda."
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel perbandingan harga bahan termurah"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[660px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                    <th className="py-2.5 pr-4">Bahan / Kebutuhan</th>
                    <th className="py-2.5 pr-4">Supplier Termurah</th>
                    <th className="py-2.5 pr-4">Harga Termurah</th>
                    <th className="py-2.5 pr-4">Harga Tertinggi</th>
                    <th className="py-2.5 pr-4">Jumlah Supplier</th>
                    <th className="py-2.5">Terakhir Dicatat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {cheapestRows.map((row) => (
                    <tr key={row.key} className="hover:bg-[#FAF9F6]">
                      <td className="py-3 pr-4 font-semibold text-[#1C1917]">
                        {row.materialName}
                      </td>
                      <td className="py-3 pr-4 text-[#44403C]">
                        {row.cheapestSupplier}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-[#0F766E] tabular-nums">
                        {formatRupiah(row.cheapestPrice)}{' '}
                        <span className="font-normal text-[#57534E]">
                          / {row.unit}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-[#44403C] tabular-nums">
                        {formatRupiah(row.highestPrice)}
                      </td>
                      <td className="py-3 pr-4 text-[#44403C] tabular-nums">
                        {row.supplierCount}
                      </td>
                      <td className="py-3 text-[#57534E]">
                        {formatDate(row.lastUpdated)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {catalogTab === 'history' && (
          filteredEntries.length === 0 ? (
            <EmptyState
              icon={<Truck className="h-8 w-8" />}
              title="Tidak ada catatan harga bahan"
              description="Belum ada riwayat harga bahan yang cocok dengan filter pencarian."
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel seluruh catatan harga bahan"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[660px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                    <th className="py-2.5 pr-4">Bahan / Kebutuhan</th>
                    <th className="py-2.5 pr-4">Supplier</th>
                    <th className="py-2.5 pr-4">Harga Beli</th>
                    <th className="py-2.5 pr-4">Tanggal</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {filteredEntries.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FAF9F6]">
                      <td className="py-3 pr-4 font-semibold text-[#1C1917]">
                        {row.raw_product_name}
                      </td>
                      <td className="py-3 pr-4 text-[#44403C]">{row.store_name}</td>
                      <td className="py-3 pr-4 font-semibold text-[#1C1917] tabular-nums">
                        {formatRupiah(row.price)}{' '}
                        <span className="font-normal text-[#57534E]">
                          / {row.unit}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-[#57534E]">
                        {formatDate(row.recorded_at)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditEntry(row)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Ubah
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-700 hover:bg-red-50"
                            onClick={() => {
                              setModalError(null);
                              setDeleteTarget({
                                kind: 'entry',
                                id: row.id,
                                label: `${row.raw_product_name} di ${row.store_name}`,
                              });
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
          )
        )}

        {catalogTab === 'suppliers' && (
          filteredStores.length === 0 ? (
            <EmptyState
              icon={<Truck className="h-8 w-8" />}
              title="Belum ada supplier terdaftar"
              description="Supplier akan otomatis tercatat saat Anda menyimpan daftar harga bahan, atau tambahkan secara manual."
              action={
                <Button onClick={openNewSupplier}>Tambah Supplier</Button>
              }
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel daftar supplier bahan baku"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                    <th className="py-2.5 pr-4">Nama Supplier</th>
                    <th className="py-2.5 pr-4">Lokasi</th>
                    <th className="py-2.5 pr-4">Kontak</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {filteredStores.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAF9F6]">
                      <td className="py-3 pr-4 font-semibold text-[#1C1917]">
                        {s.name}
                      </td>
                      <td className="py-3 pr-4 text-[#44403C]">
                        {s.location || '-'}
                      </td>
                      <td className="py-3 pr-4 text-[#44403C]">
                        {s.contact || '-'}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditSupplier(s)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Ubah
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-700 hover:bg-red-50"
                            onClick={() => {
                              setModalError(null);
                              setDeleteTarget({
                                kind: 'supplier',
                                id: s.id,
                                label: `Supplier "${s.name}" beserta seluruh catatan harganya`,
                              });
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
          )
        )}
      </Card>

      {/* Edit Harga Bahan Modal */}
      <Modal
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title="Ubah Catatan Harga Bahan"
      >
        <form onSubmit={handleSaveEntryEdit} className="space-y-4">
          {modalError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {modalError}
            </p>
          )}
          <div>
            <label
              htmlFor="edit-mat-supplier"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Supplier
            </label>
            <select
              id="edit-mat-supplier"
              name="edit_mat_supplier"
              value={editMatStoreId}
              onChange={(e) => setEditMatStoreId(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white px-3 text-sm"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="edit-mat-name"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Nama Bahan / Kebutuhan
            </label>
            <input
              id="edit-mat-name"
              name="edit_mat_name"
              type="text"
              required
              value={editMatName}
              onChange={(e) => setEditMatName(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-mat-price"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Harga Beli (Rp)
              </label>
              <input
                id="edit-mat-price"
                name="edit_mat_price"
                type="number"
                min={0}
                required
                value={editMatPrice}
                onChange={(e) => setEditMatPrice(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="edit-mat-unit"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Satuan
              </label>
              <input
                id="edit-mat-unit"
                name="edit_mat_unit"
                type="text"
                required
                value={editMatUnit}
                onChange={(e) => setEditMatUnit(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingEntry(null)}>
              Batal
            </Button>
            <Button type="submit" loading={modalSaving}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Tambah / Ubah Supplier Modal */}
      <Modal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        title={editingSupplier ? 'Ubah Supplier' : 'Tambah Supplier Baru'}
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          {modalError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {modalError}
            </p>
          )}
          <div>
            <label
              htmlFor="sup-name"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Nama Supplier
            </label>
            <input
              id="sup-name"
              name="sup_name"
              type="text"
              required
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              placeholder="Nama toko atau agen supplier"
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="sup-loc"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Lokasi
            </label>
            <input
              id="sup-loc"
              name="sup_loc"
              type="text"
              value={supLocation}
              onChange={(e) => setSupLocation(e.target.value)}
              placeholder="Alamat atau area"
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="sup-contact"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Kontak
            </label>
            <input
              id="sup-contact"
              name="sup_contact"
              type="text"
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
              placeholder="Nomor telepon / WA"
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setSupplierModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={modalSaving}>
              Simpan Supplier
            </Button>
          </div>
        </form>
      </Modal>

      {/* Konfirmasi Hapus Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Konfirmasi Hapus"
        description="Tindakan ini tidak dapat dibatalkan."
      >
        {modalError && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {modalError}
          </p>
        )}
        <p className="text-sm text-[#44403C]">
          Yakin ingin menghapus{' '}
          <strong className="text-[#1C1917]">{deleteTarget?.label}</strong>?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Batal
          </Button>
          <Button
            variant="danger"
            loading={modalSaving}
            onClick={handleConfirmDelete}
          >
            Ya, Hapus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
