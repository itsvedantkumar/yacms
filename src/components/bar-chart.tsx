import Link from 'next/link';

type Bar = {
  /** Below the bar, such as "29" or "Today". */
  label: string;
  value: number;
  /** For whoever points at the bar or hears it: "29 Dec 2026: ₹39,700". */
  name: string;
  /** What the day was made of. */
  href: string;
};

type Props = {
  caption: string;
  bars: Bar[];
  /** Of the lines, as short as it can be: "₹25k". */
  axisLabel: (value: number) => string;
};

/** The next of 1, 2, 2.5 and 5 times a power of ten. */
export function axisTop(highest: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(1, highest)));
  return [1, 2, 2.5, 5, 10].map((step) => step * power).find((top) => top >= highest)!;
}

/**
 * One bar for each day, the last one being now, before three lines: nothing, half and the
 * top. A day on which more was given back than taken has no bar, only its name.
 */
export function BarChart({ caption, bars, axisLabel }: Props) {
  const top = axisTop(Math.max(...bars.map(({ value }) => value)));
  return (
    <div className="relative h-60 pl-12">
      {[top, top / 2, 0].map((line, i) => (
        <div
          key={line}
          aria-hidden="true"
          style={{ top: `${i * 100}px` }}
          className="absolute inset-x-0 mt-2 flex items-center"
        >
          <span className="-mt-2 -mb-2 w-12 shrink-0 text-tiny text-quiet tabular-nums">
            {axisLabel(line)}
          </span>
          <span className="flex-1 border-t border-line" />
        </div>
      ))}
      <ol aria-label={caption} className="relative flex h-full gap-1.5 md:gap-2.5">
        {bars.map(({ label, value, name, href }, i) => (
          <li key={href} className="min-w-0 flex-1">
            <Link
              href={href}
              title={name}
              aria-label={name}
              className="group block h-full rounded-sm"
            >
              <span className="mt-2 flex h-50 items-end">
                <span
                  style={{ height: `${(Math.max(0, value) / top) * 100}%` }}
                  className={`w-full rounded-t-sm ${i === bars.length - 1 ? 'bg-accent' : 'bg-accent-bar group-hover:bg-accent'}`}
                />
              </span>
              <span
                aria-hidden="true"
                className={`-mx-2 mt-2 block text-center text-tiny whitespace-nowrap text-quiet ${(bars.length - 1 - i) % 2 === 1 ? 'max-md:hidden' : ''} ${i === bars.length - 1 ? 'max-md:mr-0 max-md:-ml-8 max-md:text-right' : ''}`}
              >
                {label}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
