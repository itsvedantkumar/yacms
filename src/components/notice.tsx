import type { ReactNode } from 'react';

/** A line that needs attention, such as why a bill was cancelled. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-warn-line bg-warn-tint px-3.5 py-2.5 text-warn">
      {children}
    </div>
  );
}
