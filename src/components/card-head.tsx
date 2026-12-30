import type { ReactNode } from 'react';

export type CardHeadProps = {
  title?: string;
  /** A few quiet words at the right: "Last 14 days". */
  note?: ReactNode;
  /** Buttons at the right. */
  actions?: ReactNode;
};

/** The first row of a card, if it has a name. */
export function CardHead({ title, note, actions }: CardHeadProps) {
  if (!title) return null;
  return (
    <div className="card-head">
      <h2 className="min-w-0 wrap-break-word">{title}</h2>
      {note && (
        <span
          className={`text-small text-quiet tabular-nums ${actions ? 'ml-auto' : ''}`}
        >
          {note}
        </span>
      )}
      {actions && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>
      )}
    </div>
  );
}
