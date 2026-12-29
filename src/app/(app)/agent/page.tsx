'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleX,
  History,
  Loader2,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface Session {
  id: string;
  title: string;
  created_at: string;
}

interface Message {
  id: string;
  role: 'user' | 'model';
  content: string;
  created_at: string;
  steps: { tool: string; ok: boolean }[];
}

interface Action {
  id: string;
  type: string;
  status: 'pending' | 'approved' | 'rejected' | 'failed';
  created_at: string;
  payload: {
    title?: string;
    reason?: string;
    message?: string;
    total?: number;
    changes?: { field: string; label: string; before: unknown; after: unknown }[];
  };
  result: { url?: string; error?: string } | null;
}

const STEP: Record<string, string> = {
  baca_database: 'Membaca data toko',
  analisis_penjualan: 'Menganalisis penjualan',
  rencana_belanja: 'Memprediksi kebutuhan belanja',
  cek_harga_pasar: 'Mencari dan menganalisis harga pasar',
  ajukan_pesanan: 'Menyusun pesanan',
  ajukan_ubah_produk: 'Menyusun perubahan produk',
  ajukan_tambah_produk: 'Menyusun produk baru',
  ajukan_ubah_harga_supplier: 'Menyusun perubahan harga beli',
  ajukan_tambah_harga_supplier: 'Menyusun harga beli baru',
  ajukan_hapus_harga_supplier: 'Menyusun penghapusan',
  ajukan_ubah_supplier: 'Menyusun perubahan supplier',
  analisis_keuangan: 'Menganalisis keuangan',
};

const STATUS: Record<Action['status'], { label: string; className: string }> = {
  pending: {
    label: 'Menunggu persetujuan',
    className: 'border-[#DCC48D] bg-[#F5E9CF] text-[#7A5A1A]',
  },
  approved: {
    label: 'Disetujui',
    className: 'border-[#A9C4B2] bg-[#DCE7DE] text-[#1E4D3B]',
  },
  rejected: {
    label: 'Ditolak',
    className: 'border-[#CFC6B3] bg-[#ECE6D8] text-[#4A4E44]',
  },
  failed: {
    label: 'Gagal',
    className: 'border-[#E0B3A7] bg-[#F6E0DA] text-[#8E2F1F]',
  },
};

const SUGGESTIONS = [
  'Barang apa yang hampir habis?',
  'Siapkan belanja dari supplier termurah',
  'Ringkas penjualan 30 hari terakhir',
  'Rencana belanja dengan anggaran 1 juta',
  'Cek harga pasar telur ayam',
  'Ubah stok Telur Ayam jadi 20',
];

const withLinks = (text: string) =>
  text.split(/(https?:\/\/[^\s<>()]*[^\s<>().,;:])/g).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-accent underline">
        {part}
      </a>
    ) : (
      part
    )
  );

const show = (field: string, v: unknown) => {
  if (v == null || v === '') return '-';
  return field === 'price' || field === 'default_price'
    ? `Rp${Number(v).toLocaleString('id-ID')}`
    : String(v);
};

const formatWhen = (iso: string) => {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export default function AgentPage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [actions, setActions] = useState<Action[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async (id: string | null) => {
    const res = await fetch(`/api/agent/chat${id ? `?session_id=${id}` : ''}`);
    const data = await res.json();
    if (!res.ok) return setError(data.error);
    setSessions(data.sessions);
    setMessages(data.messages);
    setActions(data.actions);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(null);
  }, [load]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, actions, pending]);

  function open(id: string | null) {
    setSessionId(id);
    setMessages([]);
    setActions([]);
    setError('');
    setShowHistory(false);
    void load(id);
  }

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    setInput('');
    setPending(text);
    try {
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, message: text }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error);
      const id = data.session_id ?? sessionId;
      setSessionId(id);
      await load(id);
      if (!data.session_id) setInput(text);
    } catch {
      setError('Koneksi terputus. Coba lagi.');
      setInput(text);
    } finally {
      setPending('');
      setBusy(false);
    }
  }

  async function decide(actionId: string, approve: boolean) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/agent/actions/${actionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve }),
      });
      if (!res.ok) setError((await res.json()).error);
      await load(sessionId);
    } catch {
      setError('Koneksi terputus. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    const res = await fetch(`/api/agent/chat?session_id=${id}`, { method: 'DELETE' });
    if (!res.ok) return setError('Gagal menghapus sesi.');
    open(id === sessionId ? null : sessionId);
  }

  const timeline = [
    ...messages.map((m) => ({ at: m.created_at, message: m, action: undefined })),
    ...actions.map((a) => ({ at: a.created_at, message: undefined, action: a })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const pendingCount = actions.filter((a) => a.status === 'pending').length;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="eyebrow text-muted">Asisten Restock · Agen AI</p>
          <h1 className="mt-2 text-[32px] leading-[1.08] font-semibold text-ink sm:text-[38px]">
            Asisten Toko
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Perintah lewat chat. Agen membaca data toko, menyusun langkah, lalu mengajukan draf
            perubahan — tidak ada data yang berubah sebelum Anda menekan Setujui.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-[4px] border border-accent-ring bg-accent-soft px-3 py-2 text-[12px] font-medium text-accent">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Mode usul · persetujuan manual</span>
        </div>
      </header>

      <div className="flex h-[calc(100dvh-17rem)] min-h-[34rem] gap-4">
        {/* Riwayat sesi */}
        <aside
          className={`${
            showHistory ? 'flex' : 'hidden'
          } w-full shrink-0 flex-col rounded-[6px] border border-border bg-surface md:flex md:w-[264px]`}
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
            <div>
              <p className="eyebrow text-muted">Riwayat</p>
              <p className="mt-0.5 text-sm font-semibold text-ink">
                {sessions.length} percakapan
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              aria-label="Tutup riwayat"
              className="flex h-10 w-10 items-center justify-center rounded-[4px] text-muted hover:bg-[#EBE5D7] hover:text-ink md:hidden"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="p-3">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => open(null)}
              className="w-full"
            >
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              Percakapan baru
            </Button>
          </div>

          <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
            {sessions.length === 0 && (
              <li className="px-2 py-4 text-xs leading-relaxed text-muted">
                Belum ada riwayat. Mulai percakapan baru dari kolom chat.
              </li>
            )}
            {sessions.map((s) => {
              const active = s.id === sessionId;
              return (
                <li
                  key={s.id}
                  className={`group flex items-stretch rounded-[4px] border ${
                    active
                      ? 'border-accent-ring bg-accent-soft/70'
                      : 'border-transparent hover:bg-canvas'
                  }`}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => open(s.id)}
                    className="min-w-0 flex-1 px-3 py-2.5 text-left"
                  >
                    <span
                      className={`block truncate text-[13px] ${
                        active ? 'font-semibold text-accent' : 'font-medium text-ink'
                      }`}
                    >
                      {s.title}
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] text-muted">
                      {formatWhen(s.created_at)}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => remove(s.id)}
                    aria-label={`Hapus percakapan: ${s.title}`}
                    className="flex w-9 shrink-0 items-center justify-center rounded-r-[4px] text-muted transition-colors hover:bg-[#F6E0DA] hover:text-[#8E2F1F]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Ruang percakapan */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[6px] border border-border bg-surface">
          <header className="flex items-center justify-between gap-3 border-b border-border bg-canvas/50 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] bg-[#12231D] text-[#D9A441]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">
                  Ruang kerja Asisten Toko
                </p>
                <p className="flex items-center gap-1.5 truncate text-xs text-muted">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                  {pendingCount > 0
                    ? `${pendingCount} draf menunggu keputusan Anda`
                    : 'Siap menerima perintah'}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-[4px] border border-border-strong bg-surface px-3 text-[13px] font-semibold text-ink md:hidden"
              onClick={() => setShowHistory(true)}
            >
              <History className="h-4 w-4" aria-hidden="true" />
              Riwayat
            </button>
          </header>

          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6" aria-live="polite">
            {timeline.length === 0 && !pending && (
              <div className="mx-auto flex max-w-xl flex-col items-center py-6 text-center sm:py-10">
                <span className="flex h-12 w-12 items-center justify-center rounded-[6px] border border-border bg-canvas text-accent">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="font-display mt-4 text-[24px] leading-tight font-semibold text-ink">
                  Mau bereskan apa di toko hari ini?
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
                  Tulis perintah seperti sedang minta tolong pegawai. Agen akan membaca data,
                  menyusun langkah, dan menyerahkan draf untuk Anda setujui.
                </p>
                <div className="mt-6 grid w-full grid-cols-1 gap-2 text-left sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => send(s)}
                      className="group flex items-center justify-between gap-3 rounded-[4px] border border-border bg-canvas/50 px-3.5 py-3 text-left text-[13px] font-medium text-ink transition-colors hover:border-accent-ring hover:bg-accent-soft/50"
                    >
                      <span>{s}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {timeline.map(({ at, message: m, action: a }) => {
              if (m) {
                const mine = m.role === 'user';
                if (mine) {
                  return (
                    <div key={m.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-[6px] rounded-br-[2px] bg-[#12231D] px-4 py-2.5 text-sm text-[#F4EFE4] sm:max-w-[75%]">
                        <p className="break-words whitespace-pre-wrap leading-relaxed">{m.content}</p>
                        <p className="mt-1 font-mono text-[10px] text-[#8FA093]">{formatWhen(at)}</p>
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={m.id} className="flex justify-start">
                    <div className="max-w-[92%] sm:max-w-[82%]">
                      <div className="mb-1.5 flex items-center gap-2">
                        <span className="eyebrow text-accent">Asisten</span>
                        <span className="font-mono text-[10px] text-muted">{formatWhen(at)}</span>
                      </div>
                      <div className="rounded-[6px] rounded-bl-[2px] border border-border bg-canvas/60 px-4 py-3 text-sm">
                        {m.steps?.length > 0 && (
                          <details className="group mb-2.5 rounded-[4px] border border-border bg-surface/80 px-3 py-2">
                            <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-ink-soft">
                              <Loader2
                                className="h-3.5 w-3.5 text-accent group-open:hidden"
                                aria-hidden="true"
                              />
                              <CheckCircle2
                                className="hidden h-3.5 w-3.5 text-accent group-open:block"
                                aria-hidden="true"
                              />
                              {m.steps.length} langkah dijalankan
                              <span className="ml-auto font-mono text-[10px] font-normal text-muted">
                                lihat detail
                              </span>
                            </summary>
                            <ul className="mt-2 space-y-1 border-t border-border pt-2">
                              {m.steps.map((s, i) => (
                                <li key={i} className="flex items-center gap-2 text-xs">
                                  {s.ok ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                                  ) : (
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#8E2F1F]" aria-hidden="true" />
                                  )}
                                  <span className="font-mono text-[10px] text-muted">
                                    {String(i + 1).padStart(2, '0')}
                                  </span>
                                  <span className={s.ok ? 'text-ink-soft' : 'text-[#8E2F1F]'}>
                                    {STEP[s.tool] ?? s.tool}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                        <p className="break-words whitespace-pre-wrap leading-relaxed text-ink">
                          {m.content}
                          {withLinks(m.content)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }

              const aObj = a!;
              const p = aObj.payload;
              const status = STATUS[aObj.status];
              return (
                <article
                  key={aObj.id}
                  className="mx-auto max-w-2xl overflow-hidden rounded-[6px] border border-border bg-surface shadow-[0_1px_0_rgba(26,28,24,0.04)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-canvas/70 px-4 py-2.5">
                    <span className="eyebrow text-muted">Draf aksi · menunggu keputusan</span>
                    <span
                      className={`inline-flex items-center rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] uppercase ${status.className}`}
                    >
                      {status.label}
                    </span>
                  </div>

                  <div className="space-y-3.5 p-4 sm:p-5">
                    <h3 className="font-display text-[19px] leading-snug font-semibold text-ink">
                      {p.title ?? 'Perubahan data toko'}
                    </h3>

                    {p.changes && p.changes.length > 0 && (
                      <div className="overflow-hidden rounded-[4px] border border-border">
                        <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-border bg-canvas/70 px-3 py-2 sm:grid">
                          <span className="eyebrow text-muted">Kolom</span>
                          <span className="eyebrow text-muted">Sebelum</span>
                          <span className="eyebrow text-muted">Sesudah</span>
                        </div>
                        {p.changes.map((c) => (
                          <div
                            key={c.field}
                            className="grid grid-cols-1 gap-1 border-b border-border px-3 py-2.5 text-sm last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-2 sm:items-center"
                          >
                            <span className="text-[12px] font-semibold text-ink-soft">{c.label}</span>
                            <span className="font-mono text-[12px] text-muted line-through tabular-nums">
                              {c.before != null && c.before !== ''
                                ? show(c.field, c.before)
                                : '—'}
                            </span>
                            <span className="font-mono text-[13px] font-semibold text-accent tabular-nums">
                              {show(c.field, c.after)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {p.message && (
                      <div className="rounded-[4px] border border-border bg-canvas/60 p-3">
                        <p className="eyebrow mb-1.5 text-muted">Isi pesan pesanan</p>
                        <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-ink-soft">
                          {p.message}
                        </p>
                      </div>
                    )}

                    {p.total != null && (
                      <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
                        <span className="eyebrow text-muted">Perkiraan total</span>
                        <span className="font-display text-[24px] leading-none font-semibold text-ink tabular-nums">
                          {show('price', p.total)}
                        </span>
                      </div>
                    )}

                    {p.reason && (
                      <p className="border-l-2 border-accent-ring pl-3 text-[13px] leading-relaxed text-muted">
                        Alasan agen: {p.reason}
                      </p>
                    )}

                    {aObj.result?.error && (
                      <p className="flex items-start gap-2 rounded-[4px] border border-[#E0B3A7] bg-[#FBF1ED] px-3 py-2 text-[13px] text-[#7A2719]">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{aObj.result.error}</span>
                      </p>
                    )}

                    {aObj.status === 'pending' && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                        <Button disabled={busy} onClick={() => decide(aObj.id, true)}>
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Setujui &amp; jalankan
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => decide(aObj.id, false)}
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Tolak
                        </Button>
                        <span className="text-xs text-muted">
                          Data baru berubah setelah Anda menyetujui.
                        </span>
                      </div>
                    )}

                    {aObj.result?.url && (
                      <a
                        className="inline-flex min-h-11 items-center gap-2 rounded-[4px] bg-accent px-4 text-sm font-semibold text-[#F7F3E8] hover:bg-accent-hover"
                        href={aObj.result.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        Buka WhatsApp untuk mengirim pesanan
                      </a>
                    )}
                  </div>
                </article>
              );
            })}

            {pending && (
              <>
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-[6px] rounded-br-[2px] bg-[#12231D] px-4 py-2.5 text-sm whitespace-pre-wrap text-[#F4EFE4] sm:max-w-[75%]">
                    {pending}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                  <span>Membaca data toko dan menyusun jawaban...</span>
                </div>
              </>
            )}
            <div ref={bottom} />
          </div>

          {error && (
            <div
              role="alert"
              className="mx-4 mb-1 flex items-start gap-2 rounded-[4px] border border-[#E0B3A7] bg-[#FBF1ED] px-3 py-2 text-[13px] text-[#7A2719] sm:mx-6"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="border-t border-border bg-canvas/40 p-3 sm:p-4">
            <div className="flex items-end gap-2">
              <textarea
                className="max-h-32 min-h-11 flex-1 resize-none rounded-[4px] border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-[#8A8D80] focus:border-accent focus:outline-none"
                aria-label="Perintah untuk asisten"
                placeholder="Contoh: siapkan belanja dari supplier termurah"
                rows={1}
                value={input}
                maxLength={1000}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
              />
              <Button loading={busy} onClick={() => send(input)} className="shrink-0">
                {!busy && <Send className="h-4 w-4" aria-hidden="true" />}
                Kirim
              </Button>
            </div>
            <p className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted">
              <span>Enter mengirim · Shift+Enter baris baru</span>
              <span className="font-mono tabular-nums">{input.length}/1000</span>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
