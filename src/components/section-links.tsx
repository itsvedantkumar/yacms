'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

type Props = {
  /** Names the group, for screen readers: "Settings". */
  label: string;
  links: { href: string; label: string }[];
};

/** Tabs between the screens of one section, such as Settings. For its `layout.tsx`. */
export function SectionLinks({ label, links }: Props) {
  const pathname = usePathname();
  // The longest match: on `/lab/bills` that is not `/lab`.
  const current = links
    .map(({ href }) => href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
  return (
    <nav
      aria-label={label}
      className="mb-5 flex flex-wrap gap-x-6 border-b border-line print:hidden"
    >
      {links.map(({ href, label }) => {
        const isCurrent = href === current;
        return (
          <Link
            key={href}
            href={href}
            aria-current={isCurrent ? 'page' : undefined}
            className="-mb-px flex min-h-11 items-center border-b-3 border-transparent font-semibold text-quiet hover:text-accent aria-[current]:border-accent aria-[current]:text-accent"
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
