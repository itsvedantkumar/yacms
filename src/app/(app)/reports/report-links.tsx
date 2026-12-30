import type { ReactNode } from 'react';
import { LinkButton } from '@/components/button';
import { Segments } from '@/components/segments';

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
      {/* Its track is a little higher than the boxes beside it. */}
      <div className="md:-mb-1 lg:-mb-0.5">
        <Segments
          label="Quick choice of days"
          current="true"
          links={choices.map((choice) => ({
            ...choice,
            isCurrent: choice.href === current,
          }))}
        />
      </div>
    </div>
  );
}
