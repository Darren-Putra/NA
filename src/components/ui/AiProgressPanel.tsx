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
      className="rounded-[6px] border border-accent/35 bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-accent-ring bg-accent-soft text-accent">
            <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
          </div>
          <div>
            <p className="eyebrow mb-1 text-muted">Sedang memproses</p>
            <h2 className="font-display text-[17px] font-semibold text-ink">{title}</h2>
            <p className="mt-0.5 text-sm text-muted">{steps[activeStepIndex]}</p>
          </div>
        </div>
        <span className="inline-flex items-center rounded-[3px] border border-border bg-canvas px-2.5 py-1 font-mono text-[11px] font-medium text-ink-soft tabular-nums">
          {elapsedSeconds} dtk
        </span>
      </div>

      <ol className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {steps.map((label, idx) => {
          const isDone = idx < activeStepIndex;
          const isCurrent = idx === activeStepIndex;
          return (
            <li
              key={label}
              className={`flex items-center gap-2 rounded-[4px] border px-3 py-2 text-xs transition-colors ${
                isCurrent
                  ? 'border-accent/45 bg-accent-soft/60 font-medium text-ink'
                  : isDone
                  ? 'border-[#A9C4B2] bg-[#DCE7DE]/60 text-[#1E4D3B]'
                  : 'border-border bg-canvas/60 text-muted'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold ${
                  isCurrent
                    ? 'bg-accent text-[#F7F3E8]'
                    : isDone
                    ? 'bg-accent text-[#F7F3E8]'
                    : 'bg-border text-muted'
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

      <div className="mt-5 space-y-2 border-t border-border pt-4" aria-hidden="true">
        <p className="eyebrow text-muted">Menyiapkan pratinjau hasil</p>
        {Array.from({ length: skeletonRows }).map((_, idx) => (
          <div
            key={idx}
            className="grid grid-cols-12 items-center gap-3 rounded-[4px] border border-border/70 bg-canvas/70 px-3 py-2.5"
          >
            <div className="col-span-6 h-3 rounded-[2px] bg-border" />
            <div className="col-span-3 h-3 rounded-[2px] bg-border/80" />
            <div className="col-span-3 h-3 rounded-[2px] bg-border/60" />
          </div>
        ))}
      </div>
    </section>
  );
}
