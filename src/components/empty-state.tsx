import type { ReactNode } from 'react';

type Props = {
  /** What is missing: "No bills on this day". */
  title: string;
  /** What to do next, in words or as a `LinkButton`. */
  children?: ReactNode;
};

export function EmptyState({ title, children }: Props) {
  return (
    <div className="rounded-[10px] border border-line bg-white px-4 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-2 text-quiet">{children}</div>}
    </div>
  );
}
