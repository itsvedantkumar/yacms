import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icon';
import { Meter } from './meter';

type Stat = {
  /** The list with what the number counts. */
  href: string;
  label: string;
  value: string | number;
  icon: IconName;
  /** A few words below the number. */
  note?: ReactNode;
  /** How much of what is possible the number is, from 0 to 1. */
  meter?: number;
  /** `filled` for the first one; `waiting` where money is still to come. */
  look?: 'filled' | 'waiting';
};

const ICON_LOOKS = {
  filled: 'bg-white/20 text-white',
  waiting: 'bg-warn-tint text-warn',
  plain: 'bg-tint text-accent',
};

/** The numbers of the day, each a link: four in a row, two on a phone. */
export function StatCards({ label, stats }: { label: string; stats: Stat[] }) {
  return (
    <ul
      aria-label={label}
      className={`grid grid-cols-2 gap-gap ${stats.length === 3 ? 'md:grid-cols-3' : 'lg:grid-cols-4'}`}
    >
      {stats.map(({ href, label, value, icon, note, meter, look }) => {
        const isFilled = look === 'filled';
        return (
          // A third one has the second row of a phone to itself.
          <li
            key={label}
            className={`grid min-w-0 ${stats.length === 3 ? 'max-md:last:col-span-2' : ''}`}
          >
            <Link
              href={href}
              className={`flex card flex-col px-gutter py-3.5 print:p-0 ${isFilled ? 'card-filled' : 'hover:border-line-strong'}`}
            >
              <span
                className={`flex items-start justify-between gap-2 font-medium md:items-center ${isFilled ? '' : 'text-quiet'}`}
              >
                {label}
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-md print:hidden ${ICON_LOOKS[look ?? 'plain']}`}
                >
                  <Icon name={icon} />
                </span>
              </span>
              <span className="mt-1.5 text-number font-semibold wrap-anywhere tabular-nums">
                {value}
              </span>
              {(note || meter !== undefined) && (
                <span
                  className={`mt-auto grid gap-2 pt-2.5 text-small tabular-nums ${isFilled ? '' : 'text-quiet'}`}
                >
                  {meter !== undefined && <Meter part={meter} onColour={isFilled} />}
                  {note && <span>{note}</span>}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
