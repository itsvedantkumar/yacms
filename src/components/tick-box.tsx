import type { ComponentProps, ReactNode } from 'react';

type Props = {
  label: ReactNode;
  hint?: ReactNode;
  /** Quiet text at the right end, such as a price. */
  end?: ReactNode;
  /** A box that belongs to the tick, such as a quantity. It is not part of the label. */
  children?: ReactNode;
} & Omit<ComponentProps<'input'>, 'type' | 'children' | 'className'>;

/** One thing to tick: a yes-or-no question, or one of several that may all be chosen. */
export function TickBox({ label, hint, end, children, ...input }: Props) {
  return (
    <div className="flex min-h-control min-w-0 items-center rounded-md border border-edge bg-surface text-control has-checked:border-accent has-checked:bg-tint has-disabled:border-line has-disabled:bg-page has-disabled:text-quiet">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center self-stretch rounded-md px-3 py-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed">
        {/* One line stands in the middle of the box; of several, the tick is by the first. */}
        <span className="flex min-w-0 flex-1 items-start gap-2.5">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-accent focus-visible:outline-none"
            {...input}
          />
          <span className="min-w-0 wrap-break-word">
            {label}
            {hint && <span className="block text-small text-quiet">{hint}</span>}
          </span>
          {end && (
            <span className="ml-auto whitespace-nowrap text-quiet tabular-nums">
              {end}
            </span>
          )}
        </span>
      </label>
      {children}
    </div>
  );
}
