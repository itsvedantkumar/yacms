'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

type Props = {
  /** Names the group, for screen readers: "Settings". */
  label: string;
  links: {
    href: string;
    label: string;
    /** Where else it is marked, for a page that is opened from this screen. */
    also?: string;
  }[];
};

/** Moves between the screens of one section, such as Settings. */
export function Tabs({ label, links }: Props) {
  const pathname = usePathname();
  // The longest match: on `/lab/bills` that is not `/lab`.
  const current = links
    .flatMap(({ href, also = href }) => [
      { href, path: href },
      { href, path: also },
    ])
    .filter(({ path }) => pathname === path || pathname.startsWith(`${path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0]?.href;
  return (
    <nav
      aria-label={label}
      className="-mx-gutter flex flex-wrap gap-x-6 border-b border-line px-gutter print:hidden"
    >
      {links.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? 'page' : undefined}
          className="-mb-px flex h-control items-center border-b-2 border-transparent text-control font-medium text-quiet hover:text-ink aria-[current]:border-accent aria-[current]:text-accent"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
