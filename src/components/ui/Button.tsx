'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-[#F7F3E8] hover:bg-accent-hover active:bg-[#102C21] border border-transparent shadow-[0_1px_0_rgba(16,44,33,0.35)]',
  secondary:
    'bg-surface text-ink hover:bg-[#F1ECDF] active:bg-[#E8E1D1] border border-border-strong',
  danger:
    'bg-[#8E2F1F] text-[#FBF3EE] hover:bg-[#7A2719] active:bg-[#5F1D12] border border-transparent',
  ghost:
    'bg-transparent text-ink-soft hover:bg-[#EBE5D7] active:bg-[#E2DBC9] border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-10 px-3 py-1.5 text-[13px] rounded-[4px] gap-1.5',
  md: 'min-h-11 px-4 py-2 text-sm rounded-[4px] gap-2',
  lg: 'min-h-12 px-5 py-2.5 text-[15px] rounded-[4px] gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-semibold tracking-[-0.005em] transition-colors disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
