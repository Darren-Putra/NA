'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'md' | 'lg' | 'xl';
  children: ReactNode;
}

const SIZE_CLASS = {
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-5xl',
};

export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  children,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  function isOutside(clientX: number, clientY: number, dialog: HTMLDialogElement) {
    const rect = dialog.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, unknown>)}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
      onPointerDown={(e) => {
        if (!dialogRef.current) return;
        pressedOutsideRef.current = isOutside(
          e.clientX,
          e.clientY,
          dialogRef.current
        );
      }}
      onPointerUp={(e) => {
        if (!dialogRef.current) return;
        if (
          pressedOutsideRef.current &&
          isOutside(e.clientX, e.clientY, dialogRef.current)
        ) {
          dialogRef.current.close();
        }
        pressedOutsideRef.current = false;
      }}
      className={`m-auto w-[calc(100%-2rem)] ${SIZE_CLASS[size]} max-h-[90dvh] overflow-y-auto rounded-[6px] border border-border bg-surface p-0 text-ink shadow-[0_24px_60px_-24px_rgba(20,28,22,0.45)]`}
    >
      {open ? (
        <>
          <div className="flex items-start justify-between gap-4 border-b border-border bg-canvas/50 px-5 py-4">
            <div>
              <h2 id={titleId} className="font-display text-[18px] leading-snug font-semibold text-ink">
                {title}
              </h2>
              {description && (
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Tutup dialog"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] text-muted hover:bg-[#EBE5D7] hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="p-5 sm:p-6">{children}</div>
        </>
      ) : null}
    </dialog>
  );
}
