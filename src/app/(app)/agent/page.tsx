'use client';
// Masih Full Ai Slopp nanti akan diubah
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';

interface Session { id: string; title: string; created_at: string }
interface Message { id: string; role: 'user' | 'model'; content: string; created_at: string; steps: { tool: string; ok: boolean }[] }
interface Action {
  id: string;
  type: string;
  status: 'pending' | 'approved' | 'rejected' | 'failed';
  created_at: string;
  payload: {
    title?: string; reason?: string; message?: string; total?: number;
    changes?: { field: string; label: string; before: unknown; after: unknown }[];
  };
  result: { url?: string; error?: string } | null;
}

const STEP: Record<string, string> = {
  baca_database: 'Membaca data toko',
  ajukan_pesanan: 'Menyusun pesanan',
  ajukan_ubah_produk: 'Menyusun perubahan produk',
  ajukan_tambah_produk: 'Menyusun produk baru',
  ajukan_ubah_harga_supplier: 'Menyusun perubahan harga beli',
  ajukan_tambah_harga_supplier: 'Menyusun harga beli baru',
  ajukan_hapus_harga_supplier: 'Menyusun penghapusan',
  ajukan_ubah_supplier: 'Menyusun perubahan supplier',
};
const STATUS = {
  pending: ['Menunggu persetujuan', 'bg-[#FEF3C7] text-[#92400E]'],
  approved: ['Disetujui', 'bg-[#CCFBF1] text-[#115E59]'],
  rejected: ['Ditolak', 'bg-[#E5E7EB] text-[#374151]'],
  failed: ['Gagal', 'bg-[#FEE2E2] text-[#B91C1C]'],
};
const SUGGESTIONS = [
  'Barang apa yang hampir habis?',
  'Siapkan belanja dari supplier termurah',
  'Ubah stok Telur Ayam jadi 20',
  'Apa produk paling laris bulan ini?',
];
const show = (field: string, v: unknown) => {
  if (v == null || v === '') return '-';
  return field === 'price' || field === 'default_price' ? `Rp${Number(v).toLocaleString('id-ID')}` : String(v);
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

  return (
    <div className="flex h-[calc(100dvh-9rem)] min-h-[28rem] gap-4">
      <aside className={`${showHistory ? 'flex' : 'hidden'} w-full flex-col gap-2 md:flex md:w-60`}>
        <Button disabled={busy} onClick={() => open(null)}>+ Percakapan baru</Button>
        <ul className="flex-1 space-y-1 overflow-y-auto">
          {sessions.map((s) => (
            <li key={s.id} className={`flex items-center rounded-lg ${s.id === sessionId ? 'bg-[#CCFBF1]' : 'hover:bg-white'}`}>
              <button disabled={busy} onClick={() => open(s.id)} className="min-w-0 flex-1 p-2 text-left text-sm">
                <span className="block truncate">{s.title}</span>
                <span className="text-muted text-xs">{new Date(s.created_at).toLocaleDateString('id-ID')}</span>
              </button>
              <button disabled={busy} onClick={() => remove(s.id)} aria-label={`Hapus ${s.title}`} className="text-muted p-2">×</button>
            </li>
          ))}
        </ul>
      </aside>

      <section className={`${showHistory ? 'hidden md:flex' : 'flex'} border-border min-w-0 flex-1 flex-col rounded-xl border bg-white`}>
        <header className="border-border flex items-center justify-between border-b p-3">
          <h1 className="font-bold">Asisten Toko</h1>
          <button className="text-accent text-sm md:hidden" onClick={() => setShowHistory(true)}>Riwayat</button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {timeline.length === 0 && !pending && (
            <div className="space-y-3 py-8 text-center">
              <p className="text-muted text-sm">Apa yang bisa saya bantu di tokomu hari ini?</p>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="border-border rounded-full border px-3 py-2 text-sm">{s}</button>
                ))}
              </div>
            </div>
          )}

          {timeline.map(({ message: m, action: a }) => {
            if (m) {
              const mine = m.role === 'user';
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm ${mine ? 'rounded-br-sm bg-[#CCFBF1]' : 'rounded-bl-sm bg-[#F3F4F6]'}`}>
                    {m.steps?.length > 0 && (
                      <details className="text-muted mb-1 text-xs">
                        <summary className="cursor-pointer">{m.steps.length} langkah</summary>
                        {m.steps.map((s, i) => <p key={i}>{s.ok ? '✓' : '✗'} {STEP[s.tool] ?? s.tool}</p>)}
                      </details>
                    )}
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                  </div>
                </div>
              );
            }
            const [label, color] = STATUS[a!.status];
            const p = a!.payload;
            return (
              <article key={a!.id} className="border-border max-w-md space-y-2 rounded-xl border p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{p.title}</h2>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${color}`}>{label}</span>
                </div>
                {p.changes?.map((c) => (
                  <p key={c.field}>
                    {c.label}: {c.before != null && <><s className="text-muted">{show(c.field, c.before)}</s> → </>}
                    <strong>{show(c.field, c.after)}</strong>
                  </p>
                ))}
                {p.message && <p className="whitespace-pre-wrap rounded-lg bg-[#F3F4F6] p-2">{p.message}</p>}
                {p.total != null && <p>Perkiraan total: <strong>{show('price', p.total)}</strong></p>}
                {p.reason && <p className="text-muted">Alasan: {p.reason}</p>}
                {a!.result?.error && <p className="text-[#B91C1C]">{a!.result.error}</p>}
                {a!.status === 'pending' && (
                  <div className="flex gap-2">
                    <Button disabled={busy} onClick={() => decide(a!.id, true)}>Setujui</Button>
                    <Button variant="secondary" disabled={busy} onClick={() => decide(a!.id, false)}>Tolak</Button>
                  </div>
                )}
                {a!.result?.url && (
                  <a className="text-accent font-semibold underline" href={a!.result.url} target="_blank" rel="noreferrer">
                    Buka WhatsApp untuk mengirim
                  </a>
                )}
              </article>
            );
          })}

          {pending && (
            <>
              <div className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-[#CCFBF1] px-4 py-2 text-sm">{pending}</p>
              </div>
              <p className="text-muted animate-pulse text-sm">Membaca data dan menyusun jawaban…</p>
            </>
          )}
          <div ref={bottom} />
        </div>

        {error && <p role="alert" className="px-4 text-sm text-[#B91C1C]">{error}</p>}
        <div className="border-border flex items-end gap-2 border-t p-3">
          <textarea
            className="border-border max-h-32 min-h-11 flex-1 resize-none rounded-lg border p-2.5 text-sm"
            aria-label="Perintah untuk asisten"
            placeholder="Tulis pesan, Enter untuk kirim"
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
          <Button loading={busy} onClick={() => send(input)}>Kirim</Button>
        </div>
      </section>
    </div>
  );
}