import type { HTMLAttributes, ReactNode } from 'react';

export type BadgeVariant = 'green' | 'blue' | 'amber' | 'red' | 'gray';

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  green: 'bg-[#DCE7DE] text-[#1E4D3B] border-[#A9C4B2]',
  blue: 'bg-[#E1EBEE] text-[#1F4A59] border-[#A9C3CC]',
  amber: 'bg-[#F5E9CF] text-[#7A5A1A] border-[#DCC48D]',
  red: 'bg-[#F6E0DA] text-[#8E2F1F] border-[#E0B3A7]',
  gray: 'bg-[#ECE6D8] text-[#4A4E44] border-[#CFC6B3]',
};

export function Badge({
  variant = 'gray',
  className = '',
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] uppercase ${VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
