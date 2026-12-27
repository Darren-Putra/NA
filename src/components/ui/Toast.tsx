'use client';

import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  variant: 'success' | 'error';
  title: string;
  description?: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
  durationMs?: number;
}

export function Toast({ toast, onDismiss, durationMs = 5500 }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss, durationMs]);

  if (!toast) return null;

  const isSuccess = toast.variant === 'success';

  return (
    <div
      role={isSuccess ? 'status' : 'alert'}
      aria-live={isSuccess ? 'polite' : 'assertive'}
      className="fixed inset-x-4 top-4 z-50 mx-auto max-w-md sm:inset-x-auto sm:top-6 sm:right-6 sm:mx-0"
    >
      <div
        className={`flex items-start gap-3 rounded-[6px] border-l-[3px] px-4 py-3.5 shadow-[0_16px_40px_-20px_rgba(20,28,22,0.45)] ${
          isSuccess
            ? 'border border-[#A9C4B2] border-l-accent bg-[#F3F8F2] text-[#173B2D]'
            : 'border border-[#E0B3A7] border-l-[#8E2F1F] bg-[#FBF1ED] text-[#7A2719]'
        }`}
      >
        {isSuccess ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
        ) : (
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#8E2F1F]" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{toast.title}</p>
          {toast.description && (
            <p className="mt-0.5 text-xs leading-relaxed opacity-90">{toast.description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup notifikasi"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] text-current/70 transition-colors hover:bg-black/5 hover:text-current"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
