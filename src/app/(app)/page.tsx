import { Suspense } from 'react';
import Link from 'next/link';
import {
  Wallet,
  CalendarRange,
  Package,
  ReceiptText,
  Truck,
  AlertTriangle,
} from 'lucide-react';
import { getCurrentProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { normalize } from '@/lib/matcher';
import { StatCard } from '@/components/ui/StatCard';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatDate, formatRupiah } from '@/lib/format';
import {
  MyDataSection,
  type MyIncomeRow,
  type MyPriceRow,
} from '@/components/dashboard/MyDataSection';
import { ShopSettingsButton } from '@/components/dashboard/ShopSettingsButton';

interface CheapestMaterialRow {
  key: string;
  materialName: string;
  cheapestSupplier: string;
  cheapestPrice: number;
  unit: string;
  highestPrice: number;
  supplierCount: number;
  lastUpdated: string;
}

interface ProductSummaryRow {
  id: string;
  name: string;
  stock: number;
  unit: string;
  default_price: number | null;
}

async function DashboardContent() {
  const current = await getCurrentProfile();
  if (!current) return null;

  const supabase = await createClient();
  const ownerId = current.profile.id;
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const monthStartStr = `${todayStr.slice(0, 7)}-01`;

  const [
    { data: monthIncomeData },
    productsRes,
    { data: priceEntriesData },
    initialIncomeRes,
    myPriceRes,
  ] = await Promise.all([
    supabase
      .from('income_logs')
      .select('date, total_amount')
      .eq('created_by', ownerId)
      .gte('date', monthStartStr),
    supabase
      .from('products')
      .select('id, name, stock, unit, default_price')
      .eq('owner_id', ownerId)
      .order('stock', { ascending: true }),
    supabase
      .from('price_entries')
      .select('store_id, raw_product_name, price, unit, recorded_at, stores(name)')
      .eq('created_by', ownerId)
      .order('recorded_at', { ascending: false })
      .limit(500),
    supabase
      .from('income_logs')
      .select(
        'id, date, discount_amount, extra_fee_amount, total_amount, created_at, income_items(id, product_id, raw_item_name, qty, unit_price, subtotal)',
        { count: 'exact' }
      )
      .eq('created_by', ownerId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(0, 14),
    supabase
      .from('price_entries')
      .select(
        'id, raw_product_name, price, unit, is_price_anomaly, recorded_at, stores(name)',
        { count: 'exact' }
      )
      .eq('created_by', ownerId)
      .order('recorded_at', { ascending: false })
      .range(0, 14),
  ]);

  let myIncomeData: Array<{
    id: string;
    date: string;
    discount_amount?: number | null;
    extra_fee_amount?: number | null;
    total_amount: number | null;
    created_at: string;
    income_items?: Array<{
      id: string;
      product_id: string | null;
      raw_item_name: string;
      qty: number;
      unit_price: number;
      subtotal: number;
    }>;
  }> = [];
  let totalIncomeCount = initialIncomeRes.count ?? 0;

  if (initialIncomeRes.error?.code === '42703') {
    const legacyIncomeRes = await supabase
      .from('income_logs')
      .select(
        'id, date, total_amount, created_at, income_items(id, product_id, raw_item_name, qty, unit_price, subtotal)',
        { count: 'exact' }
      )
      .eq('created_by', ownerId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(0, 14);
    myIncomeData = (legacyIncomeRes.data ?? []) as typeof myIncomeData;
    totalIncomeCount = legacyIncomeRes.count ?? myIncomeData.length;
  } else {
    myIncomeData = (initialIncomeRes.data ?? []) as typeof myIncomeData;
  }

  const myPriceData = myPriceRes.data;
  const totalPriceCount = myPriceRes.count ?? (myPriceData ?? []).length;

  const migrationPending = productsRes.error?.code === '42703';
  const productRows: ProductSummaryRow[] = migrationPending
    ? []
    : (productsRes.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        stock: Number(p.stock ?? 0),
        unit: p.unit || 'pcs',
        default_price: p.default_price !== null ? Number(p.default_price) : null,
      }));

  let todayIncome = 0;
  let todayTxCount = 0;
  let monthIncome = 0;
  const monthTxCount = (monthIncomeData ?? []).length;

  for (const row of monthIncomeData ?? []) {
    const amount = Number(row.total_amount ?? 0);
    monthIncome += amount;
    if (row.date === todayStr) {
      todayIncome += amount;
      todayTxCount += 1;
    }
  }

  const lowStockProducts = productRows.filter((p) => p.stock <= 5);

  // Kelompokkan harga bahan mentah termurah milik toko sendiri berdasarkan nama bahan + satuan
  const groupedMaterials = new Map<
    string,
    {
      materialName: string;
      cheapestSupplier: string;
      cheapestPrice: number;
      unit: string;
      highestPrice: number;
      suppliers: Set<string>;
      lastUpdated: string;
    }
  >();

  for (const rawRow of priceEntriesData ?? []) {
    const rawName = (rawRow.raw_product_name ?? '').trim();
    if (!rawName) continue;

    const unit = (rawRow.unit || 'pcs').trim();
    const key = `${normalize(rawName)}::${normalize(unit)}`;
    const price = Number(rawRow.price ?? 0);
    const storeRel = Array.isArray(rawRow.stores)
      ? rawRow.stores[0]
      : rawRow.stores;
    const supplierName = storeRel?.name ?? 'Supplier';
    const recordedAt = rawRow.recorded_at as string;

    const existing = groupedMaterials.get(key);
    if (!existing) {
      groupedMaterials.set(key, {
        materialName: rawName,
        cheapestSupplier: supplierName,
        cheapestPrice: price,
        unit,
        highestPrice: price,
        suppliers: new Set([rawRow.store_id as string]),
        lastUpdated: recordedAt,
      });
    } else {
      existing.suppliers.add(rawRow.store_id as string);
      if (price < existing.cheapestPrice) {
        existing.cheapestPrice = price;
        existing.cheapestSupplier = supplierName;
      }
      if (price > existing.highestPrice) {
        existing.highestPrice = price;
      }
      if (recordedAt > existing.lastUpdated) {
        existing.lastUpdated = recordedAt;
      }
    }
  }

  const cheapestMaterials: CheapestMaterialRow[] = Array.from(
    groupedMaterials.entries()
  )
    .map(([key, item]) => ({
      key,
      materialName: item.materialName,
      cheapestSupplier: item.cheapestSupplier,
      cheapestPrice: item.cheapestPrice,
      unit: item.unit,
      highestPrice: item.highestPrice,
      supplierCount: item.suppliers.size,
      lastUpdated: item.lastUpdated,
    }))
    .sort((a, b) => a.materialName.localeCompare(b.materialName, 'id'));

  const myIncomeRows: MyIncomeRow[] = (myIncomeData ?? []).map((row) => {
    const itemsRel = Array.isArray(row.income_items) ? row.income_items : [];
    const summaryParts = itemsRel
      .slice(0, 3)
      .map((it) => `${it.raw_item_name} (${it.qty})`);
    if (itemsRel.length > 3) {
      summaryParts.push(`+${itemsRel.length - 3} lainnya`);
    }
    return {
      id: row.id,
      date: row.date,
      discount_amount: Number(row.discount_amount ?? 0),
      extra_fee_amount: Number(row.extra_fee_amount ?? 0),
      total_amount: Number(row.total_amount ?? 0),
      item_summary: summaryParts.join(', ') || 'Tanpa rincian barang',
      items: itemsRel.map((it) => ({
        id: it.id,
        product_id: it.product_id ?? null,
        raw_item_name: it.raw_item_name,
        qty: Number(it.qty ?? 0),
        unit_price: Number(it.unit_price ?? 0),
        subtotal: Number(it.subtotal ?? 0),
      })),
      created_at: row.created_at,
    };
  });

  const myPriceRows: MyPriceRow[] = (myPriceData ?? []).map((row) => {
    const storeRel = Array.isArray(row.stores) ? row.stores[0] : row.stores;
    return {
      id: row.id,
      raw_product_name: row.raw_product_name,
      price: Number(row.price ?? 0),
      unit: row.unit,
      is_price_anomaly: Boolean(row.is_price_anomaly),
      recorded_at: row.recorded_at,
      store_name: storeRel?.name ?? 'Supplier',
    };
  });

  const displayName = current.profile.full_name?.trim() || 'Pemilik';
  const shopTitle = current.profile.shop_name?.trim() || `Toko ${displayName}`;

  return (
    <div className="space-y-6">
      {migrationPending && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[6px] border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Sebagian fitur stok dan pengaturan toko sedang dalam pemeliharaan sistem. Silakan hubungi admin atau coba beberapa saat lagi.
          </span>
        </div>
      )}

      <div className="flex flex-col gap-5 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="eyebrow text-muted">
            Dasbor toko · {formatDate(todayStr)}
          </p>
          <h1 className="mt-2 text-[34px] leading-[1.08] font-semibold text-ink sm:text-[40px]">
            {shopTitle}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Ringkasan penjualan harian, stok produk jual, dan harga beli bahan baku toko Anda.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <ShopSettingsButton
            ownerName={current.profile.full_name ?? ''}
            shopName={current.profile.shop_name ?? ''}
            disabled={migrationPending}
          />
          <Link
            href="/income/scan"
            className="inline-flex min-h-11 items-center gap-2 rounded-[4px] border border-transparent bg-accent px-4 text-sm font-semibold whitespace-nowrap text-[#F7F3E8] shadow-[0_1px_0_rgba(16,44,33,0.35)] transition-colors hover:bg-accent-hover"
          >
            <ReceiptText className="h-4 w-4" aria-hidden="true" />
            Catat Penjualan
          </Link>
        </div>
      </div>

      {/* Ringkasan Angka Operasional */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Penjualan Hari Ini"
          value={formatRupiah(todayIncome)}
          hint={`${todayTxCount} catatan pada ${formatDate(todayStr)}`}
          icon={<Wallet className="h-4 w-4 text-accent" />}
          tone="accent"
        />
        <StatCard
          label="Penjualan Bulan Ini"
          value={formatRupiah(monthIncome)}
          hint={`${monthTxCount} catatan sejak ${formatDate(monthStartStr)}`}
          icon={<CalendarRange className="h-4 w-4" />}
        />
        <StatCard
          label="Stok Produk Jual"
          value={`${productRows.length} produk`}
          hint={
            productRows.length === 0
              ? 'Belum ada produk jual'
              : lowStockProducts.length > 0
              ? `${lowStockProducts.length} produk stok menipis atau habis`
              : 'Seluruh stok produk masih aman'
          }
          icon={
            <Package
              className={`h-4 w-4 ${
                lowStockProducts.length > 0 ? 'text-gold' : 'text-muted'
              }`}
            />
          }
          tone={lowStockProducts.length > 0 ? 'warning' : 'default'}
        />
      </div>

      {/* Ketersediaan Stok Produk Jual */}
      <Card
        eyebrow="Katalog jual"
        title="Kondisi Stok Produk yang Dijual"
        description="Stok otomatis berkurang setiap kali Anda menyimpan catatan penjualan harian."
        action={
          <Link
            href="/master"
            className="inline-flex min-h-10 items-center rounded-[4px] border border-border-strong bg-surface px-3.5 text-[13px] font-semibold text-ink transition-colors hover:bg-[#F1ECDF]"
          >
            Kelola Stok &amp; Harga Jual
          </Link>
        }
      >
        {productRows.length === 0 ? (
          <EmptyState
            icon={<Package className="h-8 w-8" />}
            title="Belum ada produk yang dijual di toko"
            description="Tambahkan daftar produk yang Anda jual beserta stok awal dan harga jualnya."
            action={
              <Link
                href="/master"
                className="inline-flex min-h-11 items-center justify-center rounded-[4px] bg-accent px-4 text-sm font-semibold text-[#F7F3E8] hover:bg-accent-hover"
              >
                Tambah Produk Jual
              </Link>
            }
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel kondisi stok produk jual"
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-ink/15">
                  <th className="eyebrow py-2.5 pr-4 font-medium text-muted">Produk Jual</th>
                  <th className="eyebrow py-2.5 pr-4 font-medium text-muted">Sisa Stok</th>
                  <th className="eyebrow py-2.5 pr-4 font-medium text-muted">Harga Jual</th>
                  <th className="eyebrow py-2.5 font-medium text-muted">Status Stok</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {productRows.slice(0, 8).map((prod) => (
                  <tr key={prod.id} className="transition-colors hover:bg-canvas/60">
                    <td className="py-3 pr-4 font-semibold text-ink">
                      {prod.name}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[13px] font-medium text-ink tabular-nums">
                      {prod.stock} {prod.unit}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[13px] text-ink-soft tabular-nums">
                      {prod.default_price !== null
                        ? `${formatRupiah(prod.default_price)} / ${prod.unit}`
                        : '-'}
                    </td>
                    <td className="py-3">
                      {prod.stock <= 0 ? (
                        <Badge variant="red">Habis</Badge>
                      ) : prod.stock <= 5 ? (
                        <Badge variant="amber">Menipis</Badge>
                      ) : (
                        <Badge variant="green">Tersedia</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Perbandingan Harga Beli Bahan Baku / Kebutuhan */}
      <Card
        eyebrow="Belanja bahan"
        title="Harga Beli Bahan Baku Termurah"
        description="Perbandingan harga belanja bahan mentah dan kebutuhan toko dari daftar supplier Anda (terpisah dari produk jual)."
        action={
          <Link
            href="/pricelist/upload"
            className="inline-flex min-h-10 items-center rounded-[4px] border border-border-strong bg-surface px-3.5 text-[13px] font-semibold text-ink transition-colors hover:bg-[#F1ECDF]"
          >
            Catat Harga Bahan
          </Link>
        }
      >
        {cheapestMaterials.length === 0 ? (
          <EmptyState
            icon={<Truck className="h-8 w-8" />}
            title="Belum ada catatan harga bahan baku"
            description="Catat atau tempel daftar harga dari supplier bahan mentah untuk melihat tempat belanja paling hemat."
            action={
              <Link
                href="/pricelist/upload"
                className="inline-flex min-h-11 items-center justify-center rounded-[4px] bg-accent px-4 text-sm font-semibold text-[#F7F3E8] hover:bg-accent-hover"
              >
                Catat Harga Bahan Supplier
              </Link>
            }
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel perbandingan harga bahan baku termurah"
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-ink/15">
                  <th className="eyebrow py-2.5 pr-4 font-medium text-muted">Bahan / Kebutuhan</th>
                  <th className="eyebrow py-2.5 pr-4 font-medium text-muted">Supplier Termurah</th>
                  <th className="eyebrow py-2.5 pr-4 font-medium text-muted">Harga Termurah</th>
                  <th className="eyebrow py-2.5 pr-4 font-medium text-muted">Harga Tertinggi</th>
                  <th className="eyebrow py-2.5 pr-4 font-medium text-muted">Jml Supplier</th>
                  <th className="eyebrow py-2.5 font-medium text-muted">Terakhir Dicatat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {cheapestMaterials.map((row) => (
                  <tr key={row.key} className="transition-colors hover:bg-canvas/60">
                    <td className="py-3 pr-4 font-semibold text-ink">
                      {row.materialName}
                    </td>
                    <td className="py-3 pr-4 text-ink-soft">
                      {row.cheapestSupplier}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[13px] font-medium text-accent tabular-nums">
                      {formatRupiah(row.cheapestPrice)}{' '}
                      <span className="font-sans text-xs font-normal text-muted">
                        / {row.unit}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono text-[13px] text-ink-soft tabular-nums">
                      {formatRupiah(row.highestPrice)}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[13px] text-ink-soft tabular-nums">
                      {row.supplierCount}
                    </td>
                    <td className="py-3 text-[13px] text-muted">
                      {formatDate(row.lastUpdated)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Riwayat Aktivitas Toko Saya */}
      <MyDataSection
        initialIncomeLogs={myIncomeRows}
        initialIncomeTotal={totalIncomeCount}
        initialPriceEntries={myPriceRows}
        initialPriceTotal={totalPriceCount}
        shopProducts={productRows}
      />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4" role="status" aria-live="polite">
          <p className="eyebrow text-muted">Memuat ringkasan toko...</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="h-28 animate-pulse rounded-[6px] border border-border bg-surface" />
            <div className="h-28 animate-pulse rounded-[6px] border border-border bg-surface" />
            <div className="h-28 animate-pulse rounded-[6px] border border-border bg-surface" />
          </div>
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
