import type { ReactNode } from 'react';

type Props = {
  /** The screen's one job, such as "New OPD visit". */
  title: string;
  /** One quiet line under the title. */
  subtitle?: ReactNode;
  /** Right of the title, such as a `StatusBadge`. */
  badge?: ReactNode;
  /** Buttons for the whole screen. */
  children?: ReactNode;
};

export function PageHeader({ title, subtitle, badge, children }: Props) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 wrap-break-word">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="mt-1 text-small text-quiet">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2 print:hidden">{children}</div>}
    </div>
  );
}
