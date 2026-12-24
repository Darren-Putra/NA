import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}

export function Card({
  title,
  description,
  action,
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <section
      className={`rounded-xl border border-[#E5E2DC] bg-white shadow-2xs ${className}`}
      {...props}
    >
      {(title || description || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFECE6] px-5 py-4">
          <div>
            {title && (
              <h2 className="text-base font-semibold text-[#1C1917]">{title}</h2>
            )}
            {description && (
              <p className="mt-0.5 text-sm text-[#57534E]">{description}</p>
            )}
          </div>
          {action && <div className="min-w-0 max-w-full">{action}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}
