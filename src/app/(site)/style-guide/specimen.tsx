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

/** The states of one part side by side, each in a cell with its name. */
export function States({
  columns = 3,
  children,
}: {
  columns?: keyof typeof COLUMNS;
  children: ReactNode;
}) {
  return (
    <div
      className={`grid gap-px overflow-hidden rounded-lg border border-line ${COLUMNS[columns]}`}
    >
      {children}
    </div>
  );
}

export function State({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 p-4 pb-5 outline outline-line">
      <p className="mb-3 text-small text-quiet">{label}</p>
      {children}
    </div>
  );
}

/** For what normally runs from edge to edge of a page: the frame is that page. */
export function PageFrame({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line px-gutter">
      {children}
    </div>
  );
}
