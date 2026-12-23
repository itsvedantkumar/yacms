import Link from 'next/link';
import type { ReactNode } from 'react';
import { linkButtonClass } from '@/components/button';

/** Not a `Link`: it is a file, which must not be loaded before someone asks for it. */
export function CsvLink({ href }: { href: string }) {
  return (
    <a href={href} download className={linkButtonClass}>
      Download CSV
    </a>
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
    <div className="md:flex md:flex-wrap md:items-end md:gap-x-6">
      {children}
      <nav
        aria-label="Quick choice of days"
        className="mb-5 flex gap-x-6 max-md:-mt-3 md:min-h-12 md:items-center"
      >
        {choices.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={href === current ? 'true' : undefined}
            className={`${linkButtonClass} aria-[current]:text-ink aria-[current]:no-underline`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
