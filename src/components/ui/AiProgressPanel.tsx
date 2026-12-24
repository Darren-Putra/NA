'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';

interface AiProgressPanelProps {
  title: string;
  steps: string[];
  skeletonRows?: number;
}

export function AiProgressPanel({
  title,
  steps,
  skeletonRows = 3,
}: AiProgressPanelProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeStepIndex =
    steps.length <= 1
      ? 0
      : elapsedSeconds < 3
      ? 0
      : elapsedSeconds < 9
      ? Math.min(1, steps.length - 1)
      : steps.length - 1;

  return (
    <section
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="rounded-xl border border-[#0F766E]/30 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F766E]/10 text-[#0F766E]">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#1C1917]">{title}</h2>
            <p className="mt-0.5 text-sm text-[#57534E]">
              {steps[activeStepIndex]}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center rounded-md border border-[#E5E2DC] bg-[#FAF9F6] px-2.5 py-1 font-mono text-xs font-medium text-[#44403C] tabular-nums">
          Berjalan {elapsedSeconds} detik
        </span>
      </div>

      <ol className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {steps.map((label, idx) => {
          const isDone = idx < activeStepIndex;
          const isCurrent = idx === activeStepIndex;
          return (
            <li
              key={label}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                isCurrent
                  ? 'border-[#0F766E]/40 bg-[#0F766E]/5 font-medium text-[#1C1917]'
                  : isDone
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-[#E5E2DC] bg-[#FAF9F6] text-[#78716C]'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                  isCurrent
                    ? 'bg-[#0F766E] text-white'
                    : isDone
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#E5E2DC] text-[#57534E]'
                }`}
                aria-hidden="true"
              >
                {isDone ? <Check className="h-3 w-3" /> : idx + 1}
              </span>
              <span className="truncate">{label}</span>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 space-y-2.5 border-t border-[#E5E2DC] pt-4" aria-hidden="true">
        <p className="text-xs font-medium text-[#78716C]">
          Menyiapkan pratinjau hasil ekstraksi...
        </p>
        {Array.from({ length: skeletonRows }).map((_, idx) => (
          <div
            key={idx}
            className="grid grid-cols-12 items-center gap-3 rounded-lg border border-[#E5E2DC]/70 bg-[#FAF9F6] px-3 py-2.5"
          >
            <div className="col-span-6 h-3.5 rounded bg-[#E5E2DC]" />
            <div className="col-span-3 h-3.5 rounded bg-[#E5E2DC]/80" />
            <div className="col-span-3 h-3.5 rounded bg-[#E5E2DC]/60" />
          </div>
        ))}
      </div>
    </section>
  );
}
