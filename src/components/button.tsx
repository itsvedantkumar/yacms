import Link from 'next/link';
import type { ComponentProps } from 'react';

const VARIANTS = {
  /** The one main action of a screen or dialog. */
  primary:
    'border-accent bg-accent text-white hover:border-accent-dark hover:bg-accent-dark',
  secondary: 'border-edge bg-white hover:border-accent hover:text-accent',
  /** Cancelling, refunding and the like. */
  danger: 'border-danger bg-white text-danger hover:bg-danger-tint',
};
const SHAPE =
  'inline-flex min-h-12 items-center justify-center rounded-lg border px-5 py-2.5 text-center font-semibold disabled:cursor-not-allowed disabled:opacity-60';

const LINK_LOOK =
  'font-semibold text-accent underline decoration-1 underline-offset-[3px]';
/** The padding makes it tall enough to tap; the margin keeps it from moving anything. */
export const linkClass = `-my-3 py-3 ${LINK_LOOK}`;
/** For a button that looks like a link; as tall as a finger needs. */
export const linkButtonClass = `inline-flex min-h-11 items-center ${LINK_LOOK}`;

type Variant = keyof typeof VARIANTS;

export function Button({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...props
}: ComponentProps<'button'> & { variant?: Variant }) {
  return (
    <button
      type={type}
      className={`${SHAPE} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

/** A link that looks like a button. */
export function LinkButton({
  variant = 'secondary',
  className = '',
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={`${SHAPE} ${VARIANTS[variant]} ${className}`} {...props} />;
}

/** A small action next to something, such as "Change". */
export function TextButton({ className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button type="button" className={`${linkButtonClass} ${className}`} {...props} />
  );
}
