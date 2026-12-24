import type { ReactNode } from 'react';
import { LinkButton } from '@/components/button';

/** The arrow of every report, for whoever may open the list of them. */
export const backToReports = { href: '/reports', label: 'Back to Reports' };

/** A file, which must not be loaded before someone asks for it. */
export function CsvLink({ href }: { href: string }) {
  return (
    <LinkButton href={href} download prefetch={false} icon="download">
      Download CSV
    </LinkButton>
  );
}

/** The days people ask for most, one tap away. The one on screen is marked. */
export function QuickDays({
  current,
  choices,
  children,
}: {
  /** The address of the days on screen. */
  current: string;
  choices: { href: string; label: string }[];
  /** The `DateFilter` for all other days. */
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-end md:gap-3">
      {children}
      <nav aria-label="Quick choice of days" className="flex gap-1">
        {choices.map(({ href, label }) => (
          <LinkButton
            key={href}
            href={href}
            variant="quiet"
            aria-current={href === current ? 'true' : undefined}
            className="aria-[current]:bg-tint"
          >
            {label}
          </LinkButton>
        ))}
      </nav>
    </div>
  );
}
