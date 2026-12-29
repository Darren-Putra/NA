'use client';

import { Children, useState, type ReactNode } from 'react';

export function Tabs({ labels, children }: { labels: string[]; children: ReactNode }) {
  const [active, setActive] = useState(0);
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">
        {labels.map((label, i) => (
          <button
            key={label} role="tab" aria-selected={i === active} onClick={() => setActive(i)}
            className={`min-h-11 whitespace-nowrap border-b-2 px-4 text-sm font-semibold ${i === active ? 'border-accent text-accent' : 'border-transparent text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {Children.toArray(children).map((child, i) => (
        <div key={i} role="tabpanel" hidden={i !== active}>{child}</div>
      ))}
    </div>
  );
}