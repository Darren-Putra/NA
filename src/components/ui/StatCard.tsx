import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
  tone?: 'default' | 'accent' | 'warning';
}

const TONE_CLASSES: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'border-border',
  accent: 'border-accent/40',
  warning: 'border-gold/50',
};

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: StatCardProps) {
  return (
    <div
      className={`relative overflow-hidden rounded-[6px] border bg-surface p-5 ${TONE_CLASSES[tone]}`}
    >
      {tone === 'accent' && (
        <span className="absolute inset-y-0 left-0 w-[3px] bg-accent" aria-hidden="true" />
      )}
      {tone === 'warning' && (
        <span className="absolute inset-y-0 left-0 w-[3px] bg-gold" aria-hidden="true" />
      )}
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow text-muted">{label}</p>
        {icon && (
          <span className="text-muted" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      <p className="font-display mt-3 text-[30px] leading-none font-semibold tracking-[-0.02em] text-ink tabular-nums">
        {value}
      </p>
      {hint && <p className="mt-2 text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}
