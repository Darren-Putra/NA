import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  description?: string;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
}

export function Card({
  title,
  description,
  eyebrow,
  action,
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <section
      className={`rounded-[6px] border border-border bg-surface shadow-[0_1px_0_rgba(26,28,24,0.04)] ${className}`}
      {...props}
    >
      {(title || description || action || eyebrow) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0">
            {eyebrow && (
              <p className="eyebrow mb-1 text-muted">{eyebrow}</p>
            )}
            {title && (
              <h2 className="font-display text-[17px] leading-snug font-semibold text-ink">
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
                {description}
              </p>
            )}
          </div>
          {action && <div className="min-w-0 max-w-full">{action}</div>}
        </header>
      )}
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  );
}
