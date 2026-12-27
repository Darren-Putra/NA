'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Store, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

interface ShopSettingsButtonProps {
  ownerName: string;
  shopName: string;
  disabled?: boolean;
}

export function ShopSettingsButton({
  ownerName,
  shopName,
  disabled = false,
}: ShopSettingsButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draftOwnerName, setDraftOwnerName] = useState(ownerName);
  const [draftShopName, setDraftShopName] = useState(shopName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function handleOpen() {
    setError(null);
    setSuccess(null);
    setDraftOwnerName(ownerName);
    setDraftShopName(shopName);
    setOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: draftOwnerName.trim(),
          shop_name: draftShopName.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Gagal menyimpan identitas toko.');
        return;
      }
      setOpen(false);
      setSuccess('Identitas toko berhasil diperbarui.');
      router.refresh();
    } catch {
      setError('Gagal menghubungi server.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={handleOpen}
        disabled={disabled}
        title={
          disabled
            ? 'Pengaturan toko sementara dinonaktifkan selama pemeliharaan sistem.'
            : undefined
        }
        className="whitespace-nowrap"
      >
        <Store className="h-4 w-4 text-[#1E4D3B]" aria-hidden="true" />
        Pengaturan Toko
      </Button>

      {success && (
        <span className="sr-only" role="status">
          {success}
        </span>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Pengaturan Identitas Toko"
      >
        <form onSubmit={handleSave} className="space-y-4">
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
              htmlFor="dash-shop-name"
              className="mb-1 block text-sm font-medium text-[#1A1C18]"
            >
              Nama Toko / Usaha
            </label>
            <input
              id="dash-shop-name"
              name="shop_name"
              type="text"
              value={draftShopName}
              onChange={(e) => setDraftShopName(e.target.value)}
              placeholder="Ketik nama toko Anda"
              className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="dash-owner-name"
              className="mb-1 block text-sm font-medium text-[#1A1C18]"
            >
              Nama Pemilik
            </label>
            <input
              id="dash-owner-name"
              name="full_name"
              type="text"
              required
              value={draftOwnerName}
              onChange={(e) => setDraftOwnerName(e.target.value)}
              className="min-h-11 w-full rounded-[4px] border border-[#CFC6B3] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving} disabled={disabled}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Simpan
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
