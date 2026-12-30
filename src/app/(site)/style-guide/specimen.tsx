import type { ReactNode } from 'react';

type SpecimenProps = {
  name: string;
  /** What it is called in the code. */
  code?: string;
  /** When to use it, in one sentence. */
  use: ReactNode;
  children: ReactNode;
};

/** One part of the app: its name, when to use it, and what it looks like. */
export function Specimen({ name, code, use, children }: SpecimenProps) {
  return (
    <div className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-title font-semibold">{name}</h3>
        {code && <span className="text-small text-quiet">{code}</span>}
      </div>
      <p className="mt-1 mb-4 max-w-form text-pretty text-quiet">{use}</p>
      {children}
    </div>
  );
}

const COLUMNS = {
  2: 'md:grid-cols-2',
  /** Two as well, for parts that need more room. */
  wide: 'xl:grid-cols-2',
  3: 'sm:grid-cols-2 xl:grid-cols-3',
  /** Small things, which stand side by side on a phone too. */
  small: 'grid-cols-2 md:grid-cols-3',
};

/**
 * The states of one part side by side, each with its name, in one white card. With
 * `onGround` without that card, for parts that are cards themselves.
 */
export function States({
  columns = 3,
  onGround = false,
  children,
}: {
  columns?: keyof typeof COLUMNS;
  onGround?: boolean;
  children: ReactNode;
}) {
  const look = onGround
    ? 'items-start gap-x-gap gap-y-6 *:p-0 *:outline-none'
    : 'card gap-px overflow-hidden';
  return <div className={`grid ${look} ${COLUMNS[columns]}`}>{children}</div>;
}

export function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 p-4 pb-5 outline outline-line">
      <p className="mb-3 text-small text-quiet">{label}</p>
      {children}
    </div>
  );
}
