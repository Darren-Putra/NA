'use client';

import { Fragment, useState, type FormEvent } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Edit3,
  AlertCircle,
  Save,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatDateTime } from '@/lib/format';
import type { AiSettings } from '@/lib/types';

export interface AdminAiLogRow {
  id: string;
  created_at: string;
  user_name: string;
  endpoint: 'extract_pricelist' | 'extract_income';
  status: 'success' | 'error';
  items_extracted: number;
  items_edited: number;
  latency_ms: number;
  error_message: string | null;
}

interface AdminAiLogsClientProps {
  logs: AdminAiLogRow[];
  initialSettings: AiSettings;
}

export function AdminAiLogsClient({
  logs,
  initialSettings,
}: AdminAiLogsClientProps) {
  const [showConfig, setShowConfig] = useState(false);
  const [pricelistPrompt, setPricelistPrompt] = useState(
    initialSettings.pricelist_prompt
  );
  const [incomePrompt, setIncomePrompt] = useState(initialSettings.income_prompt);
  const [fuzzyThreshold, setFuzzyThreshold] = useState(
    String(initialSettings.fuzzy_threshold)
  );
  const [anomalyPercent, setAnomalyPercent] = useState(
    String(initialSettings.price_anomaly_percent)
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);

  function toggleExpand(logId: string) {
    setExpandedLogIds((prev) => ({ ...prev, [logId]: !prev[logId] }));
  }

  async function handleCopyError(logId: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLogId(logId);
      setTimeout(() => {
        setCopiedLogId((current) => (current === logId ? null : current));
      }, 2000);
    } catch {
      // Abaikan jika izin clipboard tidak tersedia
    }
  }

  const totalRequests = logs.length;
  const successCount = logs.filter((l) => l.status === 'success').length;
  const successRate =
    totalRequests > 0 ? Math.round((successCount / totalRequests) * 100) : 0;

  const avgLatency =
    totalRequests > 0
      ? Math.round(
          logs.reduce((acc, l) => acc + l.latency_ms, 0) / totalRequests
        )
      : 0;

  const sumExtracted = logs.reduce((acc, l) => acc + l.items_extracted, 0);
  const sumEdited = logs.reduce((acc, l) => acc + l.items_edited, 0);
  const editRatio =
    sumExtracted > 0 ? Math.round((sumEdited / sumExtracted) * 100) : 0;

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pricelist_prompt: pricelistPrompt,
          income_prompt: incomePrompt,
          fuzzy_threshold: Number(fuzzyThreshold),
          price_anomaly_percent: Number(anomalyPercent),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Gagal menyimpan pengaturan pembacaan.');
        return;
      }
      setSuccess('Pengaturan pembacaan otomatis berhasil diperbarui dan langsung berlaku.');
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="eyebrow text-muted">Administrasi · Log AI</p>
          <h1 className="mt-2 text-[32px] leading-[1.08] font-semibold text-ink sm:text-[38px]">
            Log Sistem &amp; Pengaturan
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Pantau riwayat pembacaan buku penjualan serta daftar harga bahan dari seluruh toko, dan sesuaikan pengaturan bila diperlukan.
          </p>
        </div>
        <Button
          variant="secondary"
          aria-expanded={showConfig}
          onClick={() => setShowConfig((prev) => !prev)}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {showConfig ? 'Tutup Pengaturan Pembacaan' : 'Ubah Pengaturan Pembacaan'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Pemindaian"
          value={String(totalRequests)}
          hint="100 aktivitas terbaru"
          icon={<Activity className="h-5 w-5" />}
        />
        <StatCard
          label="Tingkat Keberhasilan"
          value={`${successRate}%`}
          hint={`${successCount} dari ${totalRequests} berhasil`}
          icon={<CheckCircle2 className="h-5 w-5 text-[#1E4D3B]" />}
          tone="accent"
        />
        <StatCard
          label="Waktu Proses Rata-rata"
          value={`${avgLatency} ms`}
          hint="Durasi pembacaan otomatis"
          icon={<Clock className="h-5 w-5" />}
        />
        <StatCard
          label="Koreksi Pengguna"
          value={`${editRatio}%`}
          hint={`${sumEdited} disesuaikan dari ${sumExtracted} baris`}
          icon={<Edit3 className="h-5 w-5 text-amber-600" />}
        />
      </div>

      {showConfig && (
        <Card
          title="Pengaturan Pembacaan Otomatis"
          description="Sesuaikan instruksi pembacaan, ambang batas kemiripan nama barang, dan persentase peringatan lonjakan harga bahan."
        >
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-[4px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-[4px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div>
              <label
                htmlFor="pricelist-prompt"
                className="mb-1.5 block text-sm font-medium text-[#1A1C18]"
              >
                Instruksi Pembacaan Harga Bahan Supplier
              </label>
              <textarea
                id="pricelist-prompt"
                rows={4}
                required
                value={pricelistPrompt}
                onChange={(e) => setPricelistPrompt(e.target.value)}
                className="w-full rounded-[4px] border border-[#CFC6B3] bg-surface p-3 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="income-prompt"
                className="mb-1.5 block text-sm font-medium text-[#1A1C18]"
              >
                Instruksi Pembacaan Buku Penjualan Harian
              </label>
              <textarea
                id="income-prompt"
                rows={4}
                required
                value={incomePrompt}
                onChange={(e) => setIncomePrompt(e.target.value)}
                className="w-full rounded-[4px] border border-[#CFC6B3] bg-surface p-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="fuzzy-threshold"
                  className="mb-1.5 block text-sm font-medium text-[#1A1C18]"
                >
                  Ambang Kemiripan Nama Barang (0 sampai 1)
                </label>
                <input
                  id="fuzzy-threshold"
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  required
                  value={fuzzyThreshold}
                  onChange={(e) => setFuzzyThreshold(e.target.value)}
                  className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="anomaly-percent"
                  className="mb-1.5 block text-sm font-medium text-[#1A1C18]"
                >
                  Batas Peringatan Perubahan Harga Bahan (%)
                </label>
                <input
                  id="anomaly-percent"
                  type="number"
                  min={1}
                  max={500}
                  step={1}
                  required
                  value={anomalyPercent}
                  onChange={(e) => setAnomalyPercent(e.target.value)}
                  className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="pt-1">
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" aria-hidden="true" />
                Simpan Pengaturan
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card
        title="Riwayat Log Aktivitas Pembacaan"
        description="100 aktivitas pembacaan terakhir dari seluruh pemilik toko."
      >
        {logs.length === 0 ? (
          <EmptyState
            icon={<Activity className="h-8 w-8" />}
            title="Belum ada log aktivitas"
            description="Log akan tercatat saat pemilik toko memindai buku penjualan harian atau mengekstrak daftar harga bahan."
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel riwayat log aktivitas pembacaan"
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#EAE3D4] text-xs font-semibold text-[#5F6459]">
                  <th className="py-2.5 pr-3">Waktu</th>
                  <th className="py-2.5 pr-3">Toko / Pemilik</th>
                  <th className="py-2.5 pr-3">Jenis Aktivitas</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Baris Terbaca</th>
                  <th className="py-2.5 pr-3">Baris Dikoreksi</th>
                  <th className="py-2.5 pr-3">Durasi</th>
                  <th className="py-2.5">Keterangan Kendala</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DB]">
                {logs.map((log) => {
                  const hasError = Boolean(log.error_message?.trim());
                  const isExpanded = Boolean(expandedLogIds[log.id]);

                  return (
                    <Fragment key={log.id}>
                      <tr className="hover:bg-[#F9F5EC]">
                        <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-[#5F6459]">
                          {formatDateTime(log.created_at)}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-[#1A1C18]">
                          {log.user_name}
                        </td>
                        <td className="py-2.5 pr-3 text-[#3F433A]">
                          {log.endpoint === 'extract_income'
                            ? 'Buku Penjualan Harian'
                            : 'Daftar Harga Bahan'}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={log.status === 'success' ? 'green' : 'red'}>
                            {log.status === 'success' ? 'Berhasil' : 'Gagal'}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {log.items_extracted}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {log.items_edited}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-xs tabular-nums">
                          {log.latency_ms} ms
                        </td>
                        <td className="py-2.5">
                          {hasError ? (
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="max-w-[200px] truncate text-xs text-red-700"
                                title={log.error_message ?? undefined}
                              >
                                {log.error_message}
                              </span>
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                aria-label={
                                  isExpanded
                                    ? 'Tutup detail kendala'
                                    : 'Lihat pesan kendala penuh'
                                }
                                onClick={() => toggleExpand(log.id)}
                                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-[4px] border border-red-200 bg-red-50 px-2.5 text-xs font-medium text-red-800 hover:bg-red-100 active:bg-red-200"
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                                    Tutup
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                    Lihat penuh
                                  </>
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[#5F6459]">-</span>
                          )}
                        </td>
                      </tr>
                      {hasError && isExpanded && (
                        <tr className="bg-red-50/50">
                          <td colSpan={8} className="px-4 py-3">
                            <div className="rounded-[4px] border border-red-200 bg-surface p-3.5">
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-red-800">
                                  Detail Lengkap Pesan Kendala
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyError(log.id, log.error_message ?? '')
                                  }
                                  className="inline-flex min-h-11 items-center gap-1.5 rounded-[4px] border border-[#CFC6B3] bg-surface px-3 text-xs font-medium text-[#1A1C18] hover:bg-[#F1ECDF]"
                                >
                                  {copiedLogId === log.id ? (
                                    <>
                                      <Check className="h-3.5 w-3.5 text-[#1E4D3B]" aria-hidden="true" />
                                      Tersalin
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                      Salin Pesan
                                    </>
                                  )}
                                </button>
                              </div>
                              <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-[4px] bg-[#F9F5EC] p-3 font-mono text-xs text-red-900">
                                {log.error_message}
                              </pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
