import type { ReactNode } from 'react';

type Props = { title?: string; className?: string; children: ReactNode };

/** A white card. Screens are made of these on the grey page. */
export function Panel({ title, className = '', children }: Props) {
  return (
    <section
      className={`min-w-0 rounded-[10px] border border-line bg-white p-4 md:p-6 ${className}`}
    >
      {title && <h2 className="mb-4">{title}</h2>}
      {children}
    </section>
  );
}
