import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icon';
import { Meter } from './meter';

type Stat = {
  /** The list with what the number counts, where there is one. */
  href?: string;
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

/** By how many there are: the row, and the card that fills the row it would leave open. */
const ROWS: Record<number, string> = {
  3: 'md:grid-cols-3 max-md:*:last:col-span-2',
  5: 'lg:grid-cols-5 max-lg:*:first:col-span-2 print:grid-cols-5 print:*:first:col-span-1',
};

/** The numbers of the day: all in one row, two in a row on a phone. */
export function StatCards({ label, stats }: { label: string; stats: Stat[] }) {
  return (
    <ul
      aria-label={label}
      className={`grid grid-cols-2 gap-gap ${ROWS[stats.length] ?? 'lg:grid-cols-4'}`}
    >
      {stats.map(({ href, label, value, icon, note, meter, look }) => {
        const isFilled = look === 'filled';
        const card = `flex card flex-col px-gutter py-3.5 print:p-0 ${isFilled ? 'card-filled' : ''}`;
        const content = (
          <>
            <span
              // Two lines are as high as the icon, so that the numbers of a row are level.
              className={`flex items-start justify-between gap-2 leading-4.5 font-medium md:items-center ${isFilled ? '' : 'text-quiet'}`}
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
          </>
        );
        return (
          <li key={label} className="grid min-w-0">
            {href ? (
              <Link
                href={href}
                className={`${card} ${isFilled ? '' : 'hover:border-line-strong'}`}
              >
                {content}
              </Link>
            ) : (
              <div className={card}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
