'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from './button';
import { useIsHydrated } from './use-early-input';

type Props = {
  children: ReactNode;
  /** From `useForm`. Not needed inside `<form action>`. */
  isPending?: boolean;
  pendingLabel?: string;
  /** Fixed to the bottom of the screen on a phone. For the main button of a long page. */
  sticky?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
};

/**
 * The main button of a form. Off while the form is being sent, and until the scripts have
 * loaded: before that a click is lost, or loads the page again without what was typed.
 */
export function SubmitButton({
  children,
  isPending = false,
  pendingLabel = 'Saving…',
  sticky = false,
  variant = 'primary',
}: Props) {
  const isBusy = useFormStatus().pending || isPending;
  const isHydrated = useIsHydrated();
  const button = (
    <Button
      type="submit"
      variant={variant}
      disabled={isBusy || !isHydrated}
      aria-busy={isBusy || undefined}
      className="w-full"
    >
      {isBusy ? pendingLabel : children}
    </Button>
  );
  if (!sticky) return button;
  return (
    <div
      data-sticky-button
      className="docked:fixed docked:inset-x-0 docked:bottom-0 docked:z-10 docked:mb-0 docked:border-t docked:border-line docked:bg-surface docked:px-gutter docked:py-3"
    >
      {button}
    </div>
  );
}
