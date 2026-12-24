import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
  tone?: 'default' | 'accent' | 'warning';
}

const TONE_BORDER: Record<NonNullable<StatCardProps['tone']>, string> = {
  default: 'border-[#E5E2DC]',
  accent: 'border-[#99F6E4]',
  warning: 'border-amber-200',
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
      className={`rounded-xl border bg-white p-5 shadow-2xs ${TONE_BORDER[tone]}`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-[#57534E]">{label}</p>
        {icon && (
          <span className="text-[#57534E]" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight text-[#1C1917] tabular-nums">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-[#57534E]">{hint}</p>}
    </div>
  );
}
