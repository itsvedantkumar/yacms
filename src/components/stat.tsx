import Link from 'next/link';

type Stat = {
  /** The list with what the number counts. */
  href: string;
  label: string;
  value: string | number;
  detail?: string;
};

/**
 * The numbers of the day side by side, each a link; two by two on a phone. It fills what
 * it is in and has no margin of its own.
 */
export function StatStrip({ label, stats }: { label: string; stats: Stat[] }) {
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-2 overflow-hidden border-b border-line md:auto-cols-fr md:grid-flow-col md:grid-cols-none"
    >
      {stats.map((stat) => (
        // Every cell draws its top and left line; those at the outer edge are cut off.
        <li
          key={stat.label}
          // A third one has the second row of a phone to itself.
          className="-mt-px -ml-px min-w-0 border-t border-l border-line last:odd:col-span-2 md:last:odd:col-span-1"
        >
          <Link
            href={stat.href}
            className="flex h-full flex-col gap-1 px-gutter py-4 -outline-offset-2 hover:bg-page"
          >
            <span className="text-quiet">{stat.label}</span>
            <span className="text-number font-semibold wrap-anywhere tabular-nums">
              {stat.value}
            </span>
            {stat.detail && (
              <span className="text-small text-quiet tabular-nums">{stat.detail}</span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
