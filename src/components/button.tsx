import Link from 'next/link';
import type { ComponentProps } from 'react';
import { Icon, type IconName } from './icon';

const LINK_LOOK =
  'font-medium text-accent underline decoration-accent-soft underline-offset-3 hover:decoration-accent';
const VARIANTS = {
  /** The one main action of a screen or dialog. */
  primary:
    'border-accent bg-accent text-white not-disabled:hover:border-accent-dark not-disabled:hover:bg-accent-dark',
  secondary:
    'border-line-strong bg-surface text-ink not-disabled:hover:border-line-hover not-disabled:hover:bg-hover',
  /** Cancelling, refunding and the like. */
  danger:
    'border-line-strong bg-surface text-danger not-disabled:hover:border-danger not-disabled:hover:bg-danger-tint',
  /** Only the words, for actions that repeat down a list. */
  quiet: `border-transparent max-lg:text-body pointer-coarse:text-body ${LINK_LOOK}`,
  /** The same in the bar of the public page. */
  bare: 'border-transparent text-accent not-disabled:hover:bg-tint',
  /** The one action of a row, such as "Collect". Mostly `little`. */
  soft: 'border-transparent bg-tint text-accent-dark not-disabled:hover:bg-accent-soft',
};
const SHAPE =
  'inline-flex items-center justify-center gap-2 border font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:not-aria-busy:opacity-60';
const SIZES = {
  normal: 'h-control rounded-md px-button text-control',
  /** In a row of a list. As tall as the others where fingers press it. */
  little: 'h-little rounded-sm px-3.5 text-control',
  /** Only on the front page. */
  large: 'h-large rounded-md px-6 text-title',
};

/**
 * The padding makes it tall enough to tap; the margin keeps it from moving anything.
 * Both go with keyboard focus, so that the ring stands around the words only.
 */
export const linkClass = `-my-3 rounded-sm py-3 focus-visible:my-0 focus-visible:py-0 ${LINK_LOOK}`;
/** For a button that looks like a link; as tall as a finger needs. */
export const linkButtonClass = `inline-flex min-h-control items-center rounded-sm ${LINK_LOOK}`;

type Look = {
  /** A primary one in the content makes that of the title row white (globals.css). */
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  /** Before the words. */
  icon?: IconName;
};

export function Button({
  variant = 'secondary',
  size = 'normal',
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
      data-size={size}
      className={`${SHAPE} ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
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
  size = 'normal',
  icon,
  className = '',
  children,
  ...props
}: ComponentProps<typeof Link> & Look) {
  return (
    <Link
      data-button={variant}
      data-size={size}
      className={`${SHAPE} ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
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
