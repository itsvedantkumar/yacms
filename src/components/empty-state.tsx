import type { ReactNode } from 'react';

/** In place of what is not there: an empty list, or a record that does not exist. */
type Props = {
  /** What is missing: "No bills on this day". */
  title: string;
  /** What to do next, in words. */
  children?: ReactNode;
  /** One button, below the words. */
  action?: ReactNode;
};

export function EmptyState({ title, children, action }: Props) {
  return (
    <div className="rounded-lg bg-page px-4 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 text-quiet">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
