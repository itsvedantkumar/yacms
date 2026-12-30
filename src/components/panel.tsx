import type { ReactNode } from 'react';
import { CardHead, type CardHeadProps } from './card-head';

type Props = CardHeadProps & {
  /** Content that runs to the edges, such as a list with lines. */
  isFlush?: boolean;
  /** Of the content. */
  className?: string;
  children: ReactNode;
};

/** A white card, for what belongs together. Inside another card it is a part of that. */
export function Panel({
  title,
  note,
  actions,
  isFlush = false,
  className = '',
  children,
}: Props) {
  return (
    <section data-card data-flush={isFlush || undefined} className="card">
      <CardHead {...{ title, note, actions }} />
      <div className={`min-w-0 ${isFlush ? '' : 'card-body'} ${className}`}>
        {children}
      </div>
    </section>
  );
}
