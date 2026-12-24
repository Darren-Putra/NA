'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  Users,
  Package,
  ReceiptText,
  Truck,
  Pencil,
  Trash2,
  Search,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatDate, formatRupiah } from '@/lib/format';
import type { Profile } from '@/lib/types';

export interface AdminUserRow extends Profile {
  email: string;
}

export interface AdminProductRow {
  id: string;
  owner_id: string | null;
  shop_label: string;
  owner_name: string;
  owner_email: string;
  name: string;
  aliases: string[];
  unit: string;
  stock: number;
  default_price: number | null;
}

export interface AdminSalesRow {
  id: string;
  owner_id: string;
  date: string;
  total_amount: number;
  shop_label: string;
  owner_name: string;
  owner_email: string;
  created_at: string;
}

export interface AdminMaterialPriceRow {
  id: string;
  owner_id: string;
  raw_product_name: string;
  price: number;
  unit: string;
  supplier_name: string;
  shop_label: string;
  owner_name: string;
  owner_email: string;
  recorded_at: string;
}

interface AdminMasterClientProps {
  currentAdminId: string;
  migrationPending?: boolean;
  initialUsers: AdminUserRow[];
  initialProducts: AdminProductRow[];
  initialSales: AdminSalesRow[];
  initialMaterialPrices: AdminMaterialPriceRow[];
}

type ActiveTab = 'users' | 'products' | 'sales' | 'materials';

export function AdminMasterClient({
  currentAdminId,
  migrationPending = false,
  initialUsers,
  initialProducts,
  initialSales,
  initialMaterialPrices,
}: AdminMasterClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<ActiveTab>('users');
  const [query, setQuery] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');

  const [users, setUsers] = useState(initialUsers);
  const [products, setProducts] = useState(initialProducts);
  const [sales, setSales] = useState(initialSales);
  const [materials, setMaterials] = useState(initialMaterialPrices);

  const [notice, setNotice] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  // User edit modal
  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);
  const [userFullName, setUserFullName] = useState('');
  const [userShopName, setUserShopName] = useState('');
  const [userRole, setUserRole] = useState<'user' | 'admin'>('user');
  const [userActive, setUserActive] = useState(true);

  // Product edit modal
  const [editingProduct, setEditingProduct] = useState<AdminProductRow | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodUnit, setProdUnit] = useState('pcs');
  const [prodStock, setProdStock] = useState('0');
  const [prodPrice, setProdPrice] = useState('');
  const [prodAliases, setProdAliases] = useState('');

  // Sales edit modal
  const [editingSale, setEditingSale] = useState<AdminSalesRow | null>(null);
  const [saleDate, setSaleDate] = useState('');
  const [saleTotal, setSaleTotal] = useState('');

  // Material price edit modal
  const [editingMaterial, setEditingMaterial] = useState<AdminMaterialPriceRow | null>(
    null
  );
  const [matName, setMatName] = useState('');
  const [matPrice, setMatPrice] = useState('');
  const [matUnit, setMatUnit] = useState('');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'product' | 'sale' | 'material';
    id: string;
    label: string;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const q = query.trim().toLowerCase();

  const filteredUsers = users.filter((u) => {
    if (!q) return true;
    return (
      (u.full_name ?? '').toLowerCase().includes(q) ||
      (u.shop_name ?? '').toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const filteredProducts = products.filter((p) => {
    if (ownerFilter && p.owner_id !== ownerFilter) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.shop_label.toLowerCase().includes(q) ||
      p.owner_name.toLowerCase().includes(q) ||
      p.owner_email.toLowerCase().includes(q) ||
      p.aliases.some((a) => a.toLowerCase().includes(q))
    );
  });

  const filteredSales = sales.filter((s) => {
    if (ownerFilter && s.owner_id !== ownerFilter) return false;
    if (!q) return true;
    return (
      s.shop_label.toLowerCase().includes(q) ||
      s.owner_name.toLowerCase().includes(q) ||
      s.owner_email.toLowerCase().includes(q) ||
      s.date.toLowerCase().includes(q)
    );
  });

  const filteredMaterials = materials.filter((m) => {
    if (ownerFilter && m.owner_id !== ownerFilter) return false;
    if (!q) return true;
    return (
      m.raw_product_name.toLowerCase().includes(q) ||
      m.supplier_name.toLowerCase().includes(q) ||
      m.shop_label.toLowerCase().includes(q) ||
      m.owner_name.toLowerCase().includes(q) ||
      m.owner_email.toLowerCase().includes(q)
    );
  });

  function openEditUser(u: AdminUserRow) {
    setModalError(null);
    setEditingUser(u);
    setUserFullName(u.full_name ?? '');
    setUserShopName(u.shop_name ?? '');
    setUserRole(u.role);
    setUserActive(u.is_active);
  }

  function openEditProduct(p: AdminProductRow) {
    setModalError(null);
    setEditingProduct(p);
    setProdName(p.name);
    setProdUnit(p.unit);
    setProdStock(String(p.stock));
    setProdPrice(p.default_price !== null ? String(p.default_price) : '');
    setProdAliases(p.aliases.join(', '));
  }

  function openEditSale(s: AdminSalesRow) {
    setModalError(null);
    setEditingSale(s);
    setSaleDate(s.date);
    setSaleTotal(String(s.total_amount));
  }

  function openEditMaterial(m: AdminMaterialPriceRow) {
    setModalError(null);
    setEditingMaterial(m);
    setMatName(m.raw_product_name);
    setMatPrice(String(m.price));
    setMatUnit(m.unit);
  }

  async function handleSaveUser(e: FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    setModalError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: userFullName.trim(),
          shop_name: userShopName.trim() || null,
          role: userRole,
          is_active: userActive,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error ?? 'Gagal menyimpan perubahan akun.');
        return;
      }

      const updated: AdminUserRow = {
        ...(json.user as Profile),
        email: editingUser.email,
      };
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setEditingUser(null);
      setNotice(`Data akun "${updated.full_name || updated.email}" berhasil diperbarui.`);
      router.refresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    if (!editingProduct) return;
    setSaving(true);
    setModalError(null);
    setNotice(null);

    const aliases = prodAliases
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    try {
      const res = await fetch(`/api/products/${editingProduct.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: prodName.trim(),
          unit: prodUnit.trim() || 'pcs',
          stock: Number(prodStock) || 0,
          default_price: prodPrice.trim() ? Number(prodPrice) : null,
          aliases,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error ?? 'Gagal menyimpan produk.');
        return;
      }

      setProducts((prev) =>
        prev.map((p) =>
          p.id === editingProduct.id
            ? {
                ...p,
                name: json.product.name,
                unit: json.product.unit,
                stock: Number(json.product.stock ?? 0),
                default_price:
                  json.product.default_price !== null
                    ? Number(json.product.default_price)
                    : null,
                aliases: json.product.aliases ?? [],
              }
            : p
        )
      );
      setEditingProduct(null);
      setNotice(`Produk "${json.product.name}" berhasil diperbarui.`);
      router.refresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSale(e: FormEvent) {
    e.preventDefault();
    if (!editingSale) return;
    setSaving(true);
    setModalError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/income/${editingSale.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: saleDate,
          total_amount: Number(saleTotal) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error ?? 'Gagal memperbarui catatan penjualan.');
        return;
      }

      setSales((prev) =>
        prev.map((s) =>
          s.id === editingSale.id
            ? { ...s, date: saleDate, total_amount: Number(saleTotal) || 0 }
            : s
        )
      );
      setEditingSale(null);
      setNotice('Catatan penjualan berhasil diperbarui.');
      router.refresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveMaterial(e: FormEvent) {
    e.preventDefault();
    if (!editingMaterial) return;
    setSaving(true);
    setModalError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/price-entries/${editingMaterial.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_product_name: matName.trim(),
          price: Number(matPrice) || 0,
          unit: matUnit.trim() || 'pcs',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error ?? 'Gagal memperbarui harga bahan.');
        return;
      }

      setMaterials((prev) =>
        prev.map((m) =>
          m.id === editingMaterial.id
            ? {
                ...m,
                raw_product_name: matName.trim(),
                price: Number(matPrice) || 0,
                unit: matUnit.trim() || 'pcs',
              }
            : m
        )
      );
      setEditingMaterial(null);
      setNotice('Catatan harga bahan berhasil diperbarui.');
      router.refresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    setModalError(null);
    setPageError(null);
    setNotice(null);

    const url =
      deleteTarget.kind === 'product'
        ? `/api/products/${deleteTarget.id}`
        : deleteTarget.kind === 'sale'
        ? `/api/income/${deleteTarget.id}`
        : `/api/price-entries/${deleteTarget.id}`;

    try {
      const res = await fetch(url, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) {
        setModalError(json.error ?? 'Gagal menghapus data.');
        return;
      }

      if (deleteTarget.kind === 'product') {
        setProducts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      } else if (deleteTarget.kind === 'sale') {
        setSales((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      } else {
        setMaterials((prev) => prev.filter((m) => m.id !== deleteTarget.id));
      }

      setDeleteTarget(null);
      setNotice('Data berhasil dihapus.');
      router.refresh();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {migrationPending && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Pembaruan struktur penyimpanan belum dijalankan sehingga kolom nama toko dan kepemilikan produk belum aktif. Jalankan pembaruan skema database terbaru terlebih dahulu.
          </span>
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
          Kelola Toko & Data
        </h1>
        <p className="mt-1 text-sm text-[#57534E]">
          Lihat daftar akun pemilik toko beserta pemilik setiap catatan, lalu ubah data apabila diperlukan koreksi.
        </p>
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

      <Card>
        <div className="mb-5 flex flex-col gap-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="flex flex-wrap gap-1 rounded-lg bg-[#F2F0EA] p-1"
              role="tablist"
              aria-label="Kategori data lintas toko"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'users'}
                onClick={() => setTab('users')}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors ${
                  tab === 'users'
                    ? 'bg-white text-[#1C1917] shadow-2xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                Pemilik Toko ({users.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'products'}
                onClick={() => setTab('products')}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors ${
                  tab === 'products'
                    ? 'bg-white text-[#1C1917] shadow-2xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Package className="h-4 w-4" aria-hidden="true" />
                Stok & Produk ({products.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'sales'}
                onClick={() => setTab('sales')}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors ${
                  tab === 'sales'
                    ? 'bg-white text-[#1C1917] shadow-2xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <ReceiptText className="h-4 w-4" aria-hidden="true" />
                Penjualan ({sales.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'materials'}
                onClick={() => setTab('materials')}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors ${
                  tab === 'materials'
                    ? 'bg-white text-[#1C1917] shadow-2xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Truck className="h-4 w-4" aria-hidden="true" />
                Harga Bahan ({materials.length})
              </button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              {tab !== 'users' && users.length > 0 && (
                <select
                  aria-label="Filter berdasarkan pemilik toko"
                  value={ownerFilter}
                  onChange={(e) => setOwnerFilter(e.target.value)}
                  className="min-h-11 rounded-lg border border-[#D6D3CC] bg-white px-3 text-sm"
                >
                  <option value="">Semua Pemilik Toko</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.shop_name || `Toko ${u.full_name || u.email}`} ({u.full_name || u.email})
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
                  type="search"
                  aria-label="Cari data"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari pemilik, email, atau barang..."
                  className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white pr-3 pl-9 text-sm"
                />
              </div>
            </div>
          </div>
        </div>

        {tab === 'users' && (
          filteredUsers.length === 0 ? (
            <EmptyState
              icon={<Users className="h-8 w-8" />}
              title="Tidak ada akun ditemukan"
              description="Belum ada akun pemilik toko yang cocok dengan pencarian Anda."
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel daftar pemilik toko"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                    <th className="py-2.5 pr-4">Nama Toko</th>
                    <th className="py-2.5 pr-4">Pemilik & Email</th>
                    <th className="py-2.5 pr-4">Peran</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Terdaftar</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-[#FAF9F6]">
                      <td className="py-3 pr-4 font-semibold text-[#1C1917]">
                        {u.shop_name || `Toko ${u.full_name || 'Pengguna'}`}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#1C1917]">
                          {u.full_name || '-'}
                        </p>
                        {u.email && (
                          <p className="text-xs text-[#57534E]">{u.email}</p>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={u.role === 'admin' ? 'blue' : 'gray'}>
                          {u.role === 'admin' ? 'Administrator' : 'Pemilik Toko'}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={u.is_active ? 'green' : 'red'}>
                          {u.is_active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 text-[#57534E]">
                        {formatDate(u.created_at)}
                      </td>
                      <td className="py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditUser(u)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Ubah
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'products' && (
          filteredProducts.length === 0 ? (
            <EmptyState
              icon={<Package className="h-8 w-8" />}
              title="Belum ada produk toko"
              description="Produk jualan dan stok yang diinput pemilik toko akan muncul di sini."
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel stok dan produk lintas toko"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                    <th className="py-2.5 pr-4">Produk Jual</th>
                    <th className="py-2.5 pr-4">Pemilik & Toko</th>
                    <th className="py-2.5 pr-4">Stok</th>
                    <th className="py-2.5 pr-4">Harga Jual</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#FAF9F6]">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-[#1C1917]">{p.name}</p>
                        {p.aliases.length > 0 && (
                          <p className="text-xs text-[#57534E]">
                            Alias: {p.aliases.join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#1C1917]">{p.shop_label}</p>
                        <p className="text-xs text-[#57534E]">
                          {p.owner_name}
                          {p.owner_email ? ` (${p.owner_email})` : ''}
                        </p>
                      </td>
                      <td className="py-3 pr-4 font-medium text-[#1C1917] tabular-nums">
                        {p.stock} {p.unit}
                      </td>
                      <td className="py-3 pr-4 text-[#44403C] tabular-nums">
                        {p.default_price !== null
                          ? formatRupiah(p.default_price)
                          : '-'}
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
                              setModalError(null);
                              setDeleteTarget({
                                kind: 'product',
                                id: p.id,
                                label: `Produk "${p.name}" milik ${p.owner_name}`,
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

        {tab === 'sales' && (
          filteredSales.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="h-8 w-8" />}
              title="Belum ada catatan penjualan"
              description="Riwayat penjualan harian dari seluruh toko akan tampil di sini."
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel catatan penjualan lintas toko"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                    <th className="py-2.5 pr-4">Tanggal</th>
                    <th className="py-2.5 pr-4">Pemilik & Toko</th>
                    <th className="py-2.5 pr-4">Total Penjualan</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {filteredSales.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FAF9F6]">
                      <td className="py-3 pr-4 font-medium text-[#1C1917]">
                        {formatDate(s.date)}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#1C1917]">{s.shop_label}</p>
                        <p className="text-xs text-[#57534E]">
                          {s.owner_name}
                          {s.owner_email ? ` (${s.owner_email})` : ''}
                        </p>
                      </td>
                      <td className="py-3 pr-4 font-semibold text-[#1C1917] tabular-nums">
                        {formatRupiah(s.total_amount)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditSale(s)}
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
                                kind: 'sale',
                                id: s.id,
                                label: `Penjualan ${formatDate(s.date)} milik ${s.owner_name}`,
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

        {tab === 'materials' && (
          filteredMaterials.length === 0 ? (
            <EmptyState
              icon={<Truck className="h-8 w-8" />}
              title="Belum ada catatan harga bahan"
              description="Catatan harga beli bahan mentah dari seluruh toko akan tampil di sini."
            />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel harga bahan lintas toko"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs font-semibold text-[#57534E]">
                    <th className="py-2.5 pr-4">Bahan / Kebutuhan</th>
                    <th className="py-2.5 pr-4">Supplier</th>
                    <th className="py-2.5 pr-4">Pemilik & Toko</th>
                    <th className="py-2.5 pr-4">Harga Beli</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0EA]">
                  {filteredMaterials.map((m) => (
                    <tr key={m.id} className="hover:bg-[#FAF9F6]">
                      <td className="py-3 pr-4 font-semibold text-[#1C1917]">
                        {m.raw_product_name}
                      </td>
                      <td className="py-3 pr-4 text-[#44403C]">{m.supplier_name}</td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#1C1917]">{m.shop_label}</p>
                        <p className="text-xs text-[#57534E]">
                          {m.owner_name}
                          {m.owner_email ? ` (${m.owner_email})` : ''}
                        </p>
                      </td>
                      <td className="py-3 pr-4 font-semibold text-[#1C1917] tabular-nums">
                        {formatRupiah(m.price)}{' '}
                        <span className="font-normal text-[#57534E]">/ {m.unit}</span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditMaterial(m)}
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
                                kind: 'material',
                                id: m.id,
                                label: `Harga "${m.raw_product_name}" milik ${m.owner_name}`,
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

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title="Ubah Akun Pemilik Toko"
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          {modalError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {modalError}
            </p>
          )}
          <div>
            <label
              htmlFor="admin-user-shop"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Nama Toko
            </label>
            <input
              id="admin-user-shop"
              type="text"
              value={userShopName}
              onChange={(e) => setUserShopName(e.target.value)}
              placeholder="Ketik nama toko"
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="admin-user-name"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Nama Pemilik
            </label>
            <input
              id="admin-user-name"
              type="text"
              required
              value={userFullName}
              onChange={(e) => setUserFullName(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="admin-user-role"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Peran Akun
              </label>
              <select
                id="admin-user-role"
                value={userRole}
                disabled={editingUser?.id === currentAdminId}
                onChange={(e) => setUserRole(e.target.value as 'user' | 'admin')}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white px-3 text-sm"
              >
                <option value="user">Pemilik Toko</option>
                <option value="admin">Administrator</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="admin-user-status"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Status Akses
              </label>
              <select
                id="admin-user-status"
                value={userActive ? 'active' : 'inactive'}
                disabled={editingUser?.id === currentAdminId}
                onChange={(e) => setUserActive(e.target.value === 'active')}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] bg-white px-3 text-sm"
              >
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingUser(null)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Product Modal */}
      <Modal
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title="Ubah Produk & Stok Toko"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          {modalError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {modalError}
            </p>
          )}
          <div>
            <label
              htmlFor="admin-prod-name"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Nama Produk Jual
            </label>
            <input
              id="admin-prod-name"
              type="text"
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="admin-prod-stock"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Stok Saat Ini
              </label>
              <input
                id="admin-prod-stock"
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
                htmlFor="admin-prod-unit"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Satuan
              </label>
              <input
                id="admin-prod-unit"
                type="text"
                required
                value={prodUnit}
                onChange={(e) => setProdUnit(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="admin-prod-price"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Harga Jual (Rp)
              </label>
              <input
                id="admin-prod-price"
                type="number"
                min={0}
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="admin-prod-aliases"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Alias di Buku Penjualan (pisahkan koma)
            </label>
            <input
              id="admin-prod-aliases"
              type="text"
              value={prodAliases}
              onChange={(e) => setProdAliases(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingProduct(null)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Sale Modal */}
      <Modal
        open={Boolean(editingSale)}
        onClose={() => setEditingSale(null)}
        title="Ubah Catatan Penjualan"
      >
        <form onSubmit={handleSaveSale} className="space-y-4">
          {modalError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {modalError}
            </p>
          )}
          <div>
            <label
              htmlFor="admin-sale-date"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Tanggal Penjualan
            </label>
            <input
              id="admin-sale-date"
              type="date"
              required
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="admin-sale-total"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Total Penjualan (Rp)
            </label>
            <input
              id="admin-sale-total"
              type="number"
              min={0}
              required
              value={saleTotal}
              onChange={(e) => setSaleTotal(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingSale(null)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Material Price Modal */}
      <Modal
        open={Boolean(editingMaterial)}
        onClose={() => setEditingMaterial(null)}
        title="Ubah Catatan Harga Bahan"
      >
        <form onSubmit={handleSaveMaterial} className="space-y-4">
          {modalError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {modalError}
            </p>
          )}
          <div>
            <label
              htmlFor="admin-mat-name"
              className="mb-1 block text-sm font-medium text-[#1C1917]"
            >
              Nama Bahan / Kebutuhan
            </label>
            <input
              id="admin-mat-name"
              type="text"
              required
              value={matName}
              onChange={(e) => setMatName(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="admin-mat-price"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Harga Beli (Rp)
              </label>
              <input
                id="admin-mat-price"
                type="number"
                min={0}
                required
                value={matPrice}
                onChange={(e) => setMatPrice(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="admin-mat-unit"
                className="mb-1 block text-sm font-medium text-[#1C1917]"
              >
                Satuan
              </label>
              <input
                id="admin-mat-unit"
                type="text"
                required
                value={matUnit}
                onChange={(e) => setMatUnit(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-[#D6D3CC] px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingMaterial(null)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Konfirmasi Penghapusan"
        description={
          deleteTarget?.kind === 'sale'
            ? 'Menghapus catatan penjualan akan otomatis mengembalikan stok barang terkait.'
            : 'Tindakan ini tidak dapat dibatalkan.'
        }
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
          <Button variant="danger" loading={saving} onClick={handleConfirmDelete}>
            Ya, Hapus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
