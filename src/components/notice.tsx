import type { ReactNode } from 'react';
import { Icon } from './icon';

/** A line that needs attention, such as why a bill was cancelled. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-md border border-warn-line bg-warn-tint px-3 py-2 text-warn">
      <span className="py-0.5">
        <Icon name="warning" />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
