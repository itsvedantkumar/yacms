import type { ReactNode } from 'react';

type Props = { title?: string; className?: string; children: ReactNode };

/** A card, for what belongs together, such as one part of a form. */
export function Panel({ title, className = '', children }: Props) {
  return (
    <section
      className={`min-w-0 rounded-lg border border-line bg-surface p-4 md:p-5 ${className}`}
    >
      {title && <h2 className="mb-3">{title}</h2>}
      {children}
    </section>
  );
}
