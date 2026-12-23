import type { ComponentProps, ReactNode } from 'react';

type Props = { label: string; hint?: ReactNode } & Omit<ComponentProps<'input'>, 'type'>;

/** One yes-or-no question. */
export function TickBox({ label, hint, ...input }: Props) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border border-edge bg-white px-3.5 py-2.5 has-checked:border-accent has-checked:bg-tint">
      <input
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 accent-accent"
        {...input}
      />
      <span className="min-w-0">
        {label}
        {hint && <span className="block text-small text-quiet">{hint}</span>}
      </span>
    </label>
  );
}
