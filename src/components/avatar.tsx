import type { ReactNode } from 'react';

const TINTS = [
  'bg-avatar-1 text-avatar-ink-1',
  'bg-avatar-2 text-avatar-ink-2',
  'bg-avatar-3 text-avatar-ink-3',
  'bg-avatar-4 text-avatar-ink-4',
  'bg-avatar-5 text-avatar-ink-5',
  'bg-avatar-6 text-avatar-ink-6',
];
const SIZES = {
  md: 'size-9 text-tiny',
  lg: 'size-10 text-tiny',
  xl: 'size-15 text-title',
};

/** `Asha Pillai` and `Dr Asha Pillai` are both AP. */
export function initials(name: string): string {
  return name
    .replace(/^dr\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? '')
    .join('')
    .toUpperCase();
}

type Person = {
  /** Chooses the colour, so that a person has the same one everywhere. */
  id: number;
  name: string;
};

/** The initials of a person, always beside the name, and not on paper. */
export function Avatar({
  id,
  name,
  size = 'md',
  className = '',
}: Person & { size?: keyof typeof SIZES; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-semibold no-underline print:hidden ${SIZES[size]} ${TINTS[id % TINTS.length]} ${className}`}
    >
      {initials(name)}
    </span>
  );
}

/** A person in the first column of a list. On a phone without the initials. */
export function PersonCell({
  id,
  name,
  children,
  below,
}: Person & {
  /** The name as a link, where the row does not make it one. */
  children?: ReactNode;
  /** A quiet line: age and sex, or the patient ID. */
  below?: ReactNode;
}) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar id={id} name={name} className="phone:hidden" />
      <span className="min-w-0">
        <span className="block font-medium wrap-anywhere">{children ?? name}</span>
        {below && (
          <span className="block text-small font-normal text-quiet tabular-nums">
            {below}
          </span>
        )}
      </span>
    </span>
  );
}
