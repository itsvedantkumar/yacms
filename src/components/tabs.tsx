'use client';

import { usePathname } from 'next/navigation';
import { Segments } from './segments';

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
    <div className="flex">
      <Segments
        label={label}
        links={links.map(({ href, label }) => ({
          href,
          label,
          isCurrent: href === current,
        }))}
      />
    </div>
  );
}
