'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useId, useRef } from 'react';
import { Select } from './field';
import { useEarlyInput } from './use-early-input';

/** The grey track, in a card and on the ground of a page. */
const TRACK = 'flex min-w-0 flex-wrap gap-1 rounded-lg segment-track p-1 print:hidden';
const PART =
  'flex min-h-9 flex-auto items-center justify-center gap-1.5 rounded-sm px-3 text-center font-medium pointer-coarse:min-h-control max-lg:min-h-control';
const CHOSEN = 'bg-surface text-accent-dark shadow-chosen';

export type SegmentLink = {
  href: string;
  label: string;
  /** Quiet text after the label, such as "3 of 20" or `Away`. */
  end?: ReactNode;
  /** The same for a list on a phone, which holds only text. */
  endText?: string;
  isCurrent: boolean;
};

/** One of a few screens, or one of the doctors of a day: each part is a link. */
export function Segments({
  label,
  links,
  current = 'page',
  selectOnPhone = false,
}: {
  /** Names the group, for screen readers. */
  label: string;
  links: SegmentLink[];
  /** `true` where the parts are not screens of their own. */
  current?: 'page' | 'true';
  /** For names that may be long or many: a list to choose from on a phone. */
  selectOnPhone?: boolean;
}) {
  return (
    <>
      {selectOnPhone && <LinkList label={label} links={links} />}
      <nav
        aria-label={label}
        // More than fit in a row of a phone stand in even rows, none alone in its own.
        className={`${TRACK} ${selectOnPhone ? 'max-md:hidden' : ''} ${links.length > 4 ? 'max-sm:grid max-sm:flex-1 max-sm:grid-cols-3' : ''}`}
      >
        {links.map(({ href, label, end, isCurrent }) => (
          <Link
            key={href}
            href={href}
            aria-current={isCurrent ? current : undefined}
            className={`${PART} ${isCurrent ? CHOSEN : 'text-quiet hover:text-ink'}`}
          >
            {label}
            {end && <span className="font-normal tabular-nums">{end}</span>}
          </Link>
        ))}
      </nav>
    </>
  );
}

/** The same links as a list to choose from, on a phone. */
function LinkList({ label, links }: { label: string; links: SegmentLink[] }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  useEarlyInput(ref);
  return (
    <div ref={ref} className="md:hidden print:hidden">
      <Select
        aria-label={label}
        value={links.find(({ isCurrent }) => isCurrent)?.href}
        onChange={(event) => router.push(event.target.value)}
      >
        {links.map(({ href, label, endText }) => (
          <option key={href} value={href}>
            {endText ? `${label}, ${endText}` : label}
          </option>
        ))}
      </Select>
    </div>
  );
}

type Choice<Value> = {
  value: Value;
  label: string;
  /** What it says in the list of a phone, where there is room. */
  longLabel?: string;
  count?: number;
};

/** Chooses among what is on the screen already: one part chosen, on a phone from a list. */
export function SegmentChoice<Value extends string>({
  legend,
  choices,
  value,
  onChange,
  isListOnPhone = true,
}: {
  legend: string;
  choices: Choice<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  /** `false` for few and short words, which a phone has room for. */
  isListOnPhone?: boolean;
}) {
  const name = useId();
  const ref = useRef<HTMLFieldSetElement>(null);
  useEarlyInput(ref);
  return (
    <fieldset ref={ref} className="min-w-0 print:hidden">
      <legend className="sr-only">{legend}</legend>
      {isListOnPhone && (
        <div className="md:hidden">
          <Select
            aria-label={legend}
            value={value}
            onChange={(event) => onChange(event.target.value as Value)}
          >
            {choices.map(({ value, label, longLabel = label, count }) => (
              <option key={value} value={value}>
                {count === undefined ? longLabel : `${longLabel} (${count})`}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div
        className={`${TRACK} ${isListOnPhone ? 'max-md:hidden' : 'max-sm:*:basis-1/4'}`}
      >
        {choices.map((choice) => (
          <label
            key={choice.value}
            className={`${PART} relative cursor-pointer text-quiet hover:text-ink has-checked:bg-surface has-checked:text-accent-dark has-checked:shadow-chosen has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent`}
          >
            <input
              type="radio"
              name={name}
              value={choice.value}
              checked={value === choice.value}
              onChange={() => onChange(choice.value)}
              className="absolute inset-0 cursor-pointer appearance-none focus-visible:outline-none"
            />
            {choice.label}
            {choice.count !== undefined && (
              <span className="font-normal tabular-nums">{choice.count}</span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
