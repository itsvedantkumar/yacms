import Link from 'next/link';
import type { ComponentProps } from 'react';
import { Icon, type IconName } from './icon';

const VARIANTS = {
  /** The one main action of a screen or dialog. */
  primary:
    'border-accent bg-accent text-white not-disabled:hover:border-accent-dark not-disabled:hover:bg-accent-dark',
  secondary:
    'border-line-strong bg-surface text-ink not-disabled:hover:border-edge not-disabled:hover:bg-page',
  /** Cancelling, refunding and the like. */
  danger:
    'border-line-strong bg-surface text-danger not-disabled:hover:border-danger not-disabled:hover:bg-danger-tint',
  /** Only the words, for actions that repeat down a list. */
  quiet: 'border-transparent text-accent not-disabled:hover:bg-tint',
};
const SHAPE =
  'inline-flex h-control items-center justify-center gap-2 rounded-md border px-3 text-control font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:not-aria-busy:opacity-60';

const LINK_LOOK =
  'font-medium text-accent underline decoration-accent-soft underline-offset-3 hover:decoration-accent';
/**
 * The padding makes it tall enough to tap; the margin keeps it from moving anything.
 * Both go with keyboard focus, so that the ring stands around the words only.
 */
export const linkClass = `-my-3 rounded-sm py-3 focus-visible:my-0 focus-visible:py-0 ${LINK_LOOK}`;
/** For a button that looks like a link; as tall as a finger needs. */
export const linkButtonClass = `inline-flex min-h-control items-center rounded-sm ${LINK_LOOK}`;

type Look = {
  /** A primary one in `<main>` makes that of the header white (globals.css). */
  variant?: keyof typeof VARIANTS;
  /** Before the words. */
  icon?: IconName;
};

export function Button({
  variant = 'secondary',
  icon,
  className = '',
  type = 'button',
  children,
  ...props
}: ComponentProps<'button'> & Look) {
  return (
    <button
      type={type}
      data-button={variant}
      className={`${SHAPE} ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** A link that looks like a button. */
export function LinkButton({
  variant = 'secondary',
  icon,
  className = '',
  children,
  ...props
}: ComponentProps<typeof Link> & Look) {
  return (
    <Link
      data-button={variant}
      className={`${SHAPE} ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}

/** A small action next to something, such as "Change". */
export function TextButton({ className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button type="button" className={`${linkButtonClass} ${className}`} {...props} />
  );
}
