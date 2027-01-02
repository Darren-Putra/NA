'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronRight, History, Loader2,
  MessageSquarePlus, Send, Sparkles, Trash2, XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface Session { id: string; title: string; created_at: string }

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
  ajukan_pembelian_stok: 'Menyusun pembelian stok',
  ajukan_penjualan: 'Menyusun catatan penjualan',
  ajukan_stok_keluar: 'Menyusun barang keluar',
};

const STATUS: Record<Action['status'], { label: string; className: string }> = {
  pending: { label: 'Menunggu persetujuan', className: 'bg-[#F5E9CF] text-[#7A5A1A]' },
  approved: { label: 'Disetujui', className: 'bg-[#DCE7DE] text-[#1E4D3B]' },
  rejected: { label: 'Ditolak', className: 'bg-[#ECE6D8] text-[#4A4E44]' },
  failed: { label: 'Gagal', className: 'bg-[#F6E0DA] text-[#8E2F1F]' },
};

const SUGGESTIONS = [
  'Barang apa yang hampir habis?',
  'Siapkan belanja dari supplier termurah',
  'Ringkas penjualan 30 hari terakhir',
  'Rencana belanja dengan anggaran 1 juta',
  'Cek harga pasar telur ayam',
  'Ubah stok Telur Ayam jadi 20',
];

// Keterangan ringan selama agen bekerja; hanya perkiraan tahap, bukan progres nyata.
const PHASES = [
  'Membaca data toko',
  'Memeriksa stok dan penjualan',
  'Menyusun langkah',
  'Menyiapkan jawaban',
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

// Baris "- Nama: keterangan" ditampilkan sebagai daftar dua kolom.
const renderReply = (text: string) =>
  text.split('\n').map((line, i) => {
    const item = line.match(/^\s*[-•]\s+([^:]+):\s+(.+)$/);
    if (item) {
      return (
        <div key={i} className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2">
          <span className="font-medium">{item[1]}</span>
          <span className="text-muted tabular-nums">{withLinks(item[2])}</span>
        </div>
      );
    }
    return line.trim() ? <p key={i}>{withLinks(line)}</p> : <div key={i} className="h-2" />;
  });

const show = (field: string, v: unknown) => {
  if (v == null || v === '') return '-';
  return field === 'price' || field === 'default_price'
    ? `Rp${Number(v).toLocaleString('id-ID')}`
    : String(v);
};

const formatWhen = (iso: string) => {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
    }).format(new Date(iso));
  } catch {
    return '';
  }
};

const wibDateKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date);

const dateKeyOf = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'unknown' : wibDateKey(d);
};

const dateHeading = (key: string) => {
  if (key === 'unknown') return 'Tidak diketahui';
  const now = new Date();
  if (key === wibDateKey(now)) return 'Hari ini';
  if (key === wibDateKey(new Date(now.getTime() - 86_400_000))) return 'Kemarin';
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(new Date(`${key}T00:00:00+07:00`));
};

const groupSessions = (list: Session[]) => {
  const groups: { key: string; label: string; items: Session[] }[] = [];
  for (const s of list) {
    const key = dateKeyOf(s.created_at);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(s);
    else groups.push({ key, label: dateHeading(key), items: [s] });
  }
  return groups;
};

export default function AgentPage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [actions, setActions] = useState<Action[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState('');
  const [phase, setPhase] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);

  // Tinggi panel mengikuti sisa layar: HP, tablet, desktop, termasuk saat keyboard muncul.
  useEffect(() => {
    const fit = () => {
      const el = shell.current;
      if (!el) return;
      const viewport = window.visualViewport?.height ?? window.innerHeight;
      const top = Math.max(0, el.getBoundingClientRect().top);
      el.style.height = `${Math.max(360, viewport - top)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
      window.visualViewport?.removeEventListener('resize', fit);
    };
  }, []);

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
    if (messages.length === 0 && actions.length === 0 && !pending) return;
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, actions, pending]);

  useEffect(() => {
    if (!pending) return;
    const t = window.setInterval(() => setPhase((p) => (p + 1) % PHASES.length), 2400);
    return () => window.clearInterval(t);
  }, [pending]);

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
    setPhase(0);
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
  const empty = timeline.length === 0 && !pending;

  return (
    <div
      ref={shell}
      data-fullbleed
      className="flex h-dvh w-full overflow-hidden bg-surface">
      {/* Riwayat */}
      <aside className={`chat-history ${showHistory ? 'is-open' : ''} shrink-0 flex-col bg-[#EFECE3] text-ink`}>
        <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
          <span className="font-display text-base font-semibold text-ink">Riwayat Chat</span>
          <button
            type="button"
            onClick={() => setShowHistory(false)}
            aria-label="Tutup riwayat"
            className="chat-toggle h-11 w-11 items-center justify-center rounded-[4px] text-muted hover:bg-white/60 hover:text-ink"
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="px-3 pb-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => open(null)}
            className="flex min-h-11 w-full items-center gap-2 rounded-[8px] border border-border bg-surface px-3 text-[13px] font-semibold text-ink hover:border-gold disabled:opacity-50"
          >
            <MessageSquarePlus className="h-4 w-4 text-accent" aria-hidden="true" />
            Chat Baru
          </button>
        </div>
        <ul className="flex-1 overflow-y-auto px-2 pb-3">
          {sessions.length === 0 && (
            <li className="px-2 py-3 text-xs text-muted">Belum ada riwayat.</li>
          )}
          {groupSessions(sessions).map((group) => (
            <li key={group.key}>
              <p className="px-2 pt-3 pb-1 font-sans text-[11px] font-semibold tracking-wide text-ink-soft uppercase">{group.label}</p>
              <ul>
                {group.items.map((s) => {
                  const active = s.id === sessionId;
                  return (
                    <li key={s.id} className="group border-b border-border last:border-b-0">
                      <div className={`flex my-1 rounded-[6px] transition-colors ${active ? 'bg-accent-soft' : 'hover:bg-white/60'}`}>
                        <button type="button" disabled={busy} onClick={() => open(s.id)} className="min-w-0 flex-1 px-3 py-2 text-left">
                          <span className={`block truncate text-[13px] ${active ? 'font-semibold text-accent' : 'text-ink-soft'}`}>{s.title}</span>
                          <span className={`block text-[11px] ${active ? 'text-accent/70' : 'text-muted'}`}>{formatWhen(s.created_at)}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => remove(s.id)}
                          aria-label={`Hapus percakapan: ${s.title}`}
                          className={`flex w-11 items-center md:w-8 justify-center opacity-0 hover:text-[#8E2F1F] focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100 ${active ? 'text-accent/70' : 'text-muted'}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </aside>

      {/* Percakapan */}
      <section className={`chat-room ${showHistory ? 'is-covered' : ''} min-w-0 flex-1 flex-col md:border-l md:border-border`}>
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold text-ink">Asisten Toko</h1>
            <p className="truncate text-xs text-muted">
              {pendingCount > 0
                ? `${pendingCount} draf menunggu keputusan Anda`
                : 'Data tidak berubah sebelum Anda menekan Setujui'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className="chat-toggle min-h-11 items-center gap-2 rounded-[4px] border border-border px-3 text-[13px] font-semibold text-ink"
          >
            <History className="h-4 w-4" aria-hidden="true" />
            Riwayat
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6" aria-live="polite">
          <div className="flex w-full flex-col gap-4">
            {empty && (
              <div className="mx-auto w-full max-w-3xl pt-6">
                <h2 className="font-display text-2xl font-semibold text-ink">Mau bereskan apa hari ini?</h2>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy}
                      onClick={() => send(s)}
                      className="flex items-center justify-between gap-3 rounded-[6px] border border-border px-3 py-3 text-left text-[13px] font-medium text-ink hover:border-gold hover:bg-canvas"
                    >
                      {s}
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {timeline.map(({ at, message: m, action: a }) => {
              if (m) {
                if (m.role === 'user') {
                  return (
                    <div key={m.id} className="flex w-full justify-end">
                      <p
                        title={formatWhen(at)}
                        className="ml-auto max-w-[85%] rounded-[10px] rounded-br-[2px] bg-[#12231D] px-4 py-2 text-sm break-words whitespace-pre-wrap text-[#F4EFE4] sm:max-w-[560px]"
                      >
                        {m.content}
                      </p>
                    </div>
                  );
                }
                return (
                  <div
                    key={m.id}
                    title={formatWhen(at)}
                    className="w-fit max-w-[92%] self-start rounded-[10px] rounded-bl-[2px] border border-border bg-canvas px-4 py-3 text-sm leading-relaxed break-words text-ink sm:max-w-[680px]"
                  >
                    {m.steps?.length > 0 && (
                      <details className="mb-2 text-xs text-muted">
                        <summary className="cursor-pointer font-medium">{m.steps.length} langkah dijalankan</summary>
                        <ul className="mt-2 space-y-1">
                          {m.steps.map((s, i) => (
                            <li key={i} className={`flex items-center gap-2 ${s.ok ? '' : 'text-[#8E2F1F]'}`}>
                              {s.ok ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                              ) : (
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {STEP[s.tool] ?? s.tool}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <div className="space-y-1">{renderReply(m.content)}</div>
                  </div>
                );
              }

              const act = a!;
              const p = act.payload;
              const status = STATUS[act.status];
              return (
                <article key={act.id} className="w-full max-w-2xl space-y-3 rounded-[8px] border border-border border-l-4 border-l-gold bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold text-ink">{p.title ?? 'Perubahan data toko'}</h3>
                    <span className={`rounded-[4px] px-2 py-1 text-[11px] font-semibold ${status.className}`}>{status.label}</span>
                  </div>

                  {p.changes && p.changes.length > 0 && (
                    <dl className="divide-y divide-border border-y border-border text-[13px]">
                      {p.changes.map((c) => (
                        <div key={c.field} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <dt className="text-ink-soft">{c.label}</dt>
                          <dd className="flex items-center gap-2 tabular-nums">
                            <span className="text-muted line-through">{show(c.field, c.before)}</span>
                            <ChevronRight className="h-3 w-3 text-muted" aria-label="menjadi" />
                            <span className="font-semibold text-accent">{show(c.field, c.after)}</span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  {p.message && (
                    <p className="rounded-[4px] bg-canvas p-3 text-[13px] whitespace-pre-wrap text-ink-soft">{p.message}</p>
                  )}

                  {p.total != null && (
                    <div className="flex items-baseline justify-between text-sm text-muted">
                      Perkiraan total
                      <span className="font-display text-xl font-semibold text-ink tabular-nums">{show('price', p.total)}</span>
                    </div>
                  )}

                  {p.reason && <p className="text-xs text-muted">Alasan agen: {p.reason}</p>}

                  {act.result?.error && (
                    <p role="alert" className="text-[13px] text-[#8E2F1F]">{act.result.error}</p>
                  )}

                  {act.status === 'pending' && (
                    <div className="grid gap-2 sm:flex">
                      <Button disabled={busy} onClick={() => decide(act.id, true)}>
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Setujui &amp; jalankan
                      </Button>
                      <Button variant="secondary" disabled={busy} onClick={() => decide(act.id, false)}>
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Tolak
                      </Button>
                    </div>
                  )}

                  {act.result?.url && (
                    <a
                      href={act.result.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-10 items-center gap-2 rounded-[4px] bg-accent px-4 text-sm font-semibold text-[#F7F3E8] hover:bg-accent-hover"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      Buka WhatsApp untuk mengirim pesanan
                    </a>
                  )}
                </article>
              );
            })}

            {pending && (
              <>
                <div className="flex w-full justify-end">
                  <p className="ml-auto max-w-[85%] rounded-[10px] rounded-br-[2px] bg-[#12231D] px-4 py-2 text-sm whitespace-pre-wrap text-[#F4EFE4] sm:max-w-[560px]">
                    {pending}
                  </p>
                </div>
                <div className="flex w-full items-end justify-start gap-2">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-accent-ring bg-accent-soft text-accent"
                    aria-hidden="true"
                  >
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-[10px] rounded-bl-[2px] border border-border bg-canvas px-4 py-3 text-sm text-ink-soft"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="flex items-center gap-1" aria-hidden="true">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.3s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.15s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent" />
                      </span>
                      <span className="text-[13px]">{PHASES[phase]}...</span>
                    </span>
                  </div>
                </div>
              </>
            )}
            <div ref={bottom} />
          </div>
        </div>

        {/* Input */}
        <div className="border-t border-border bg-canvas px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
          <div className="w-full">
            {error && (
              <p role="alert" className="mb-2 flex items-center gap-2 text-[13px] text-[#8E2F1F]">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}
            {!empty && (
              <div className="mb-2 flex gap-2 overflow-x-auto [scrollbar-width:none]">
                {SUGGESTIONS.slice(0, 4).map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={busy}
                    onClick={() => send(s)}
                    className="min-h-10 shrink-0 rounded-full border border-border bg-surface px-4 text-xs text-ink-soft hover:border-gold disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2 rounded-[8px] border border-border-strong bg-surface p-2 focus-within:ring-2 focus-within:ring-[#D9A441]/50">
              <textarea
                className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-base text-ink sm:text-sm placeholder:text-muted focus:outline-none"
                aria-label="Perintah untuk asisten"
                placeholder="Tulis perintah..."
                rows={1}
                value={input}
                maxLength={1000}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  // Di layar sentuh, Enter = baris baru; kirim lewat tombol.
                  if (window.matchMedia('(pointer: coarse)').matches) return;
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
              />
              <button
                type="button"
                disabled={busy || !input.trim()}
                onClick={() => send(input)}
                aria-label="Kirim"
                className="inline-flex min-h-11 min-w-11 justify-center items-center gap-2 rounded-[4px] bg-[#D9A441] px-4 text-sm font-semibold text-[#12231D] hover:bg-[#C9973A] disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Kirim</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}