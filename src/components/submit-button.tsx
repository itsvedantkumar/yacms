'use client';

import { type ReactNode, useId } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from './button';
import type { PaymentInput } from './payment-fields';
import { PaymentLine } from './payment-line';
import { useIsHydrated } from './use-early-input';

type Props = {
  children: ReactNode;
  /** From `useForm`. Not needed inside `<form action>`. */
  isPending?: boolean;
  pendingLabel?: string;
  /** Fixed to the bottom of the screen on a phone. For the main button of a long page. */
  sticky?: boolean;
  /**
   * What a `sticky` button that takes money records, as the action gets it. The amount and
   * the mode then stand above it on a phone.
   */
  payments?: PaymentInput[];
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
  payments,
  variant = 'primary',
}: Props) {
  const lineId = useId();
  const isBusy = useFormStatus().pending || isPending;
  const isHydrated = useIsHydrated();
  const button = (
    <Button
      type="submit"
      variant={variant}
      disabled={isBusy || !isHydrated}
      aria-busy={isBusy || undefined}
      aria-describedby={payments && lineId}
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
      {payments && <PaymentLine id={lineId} payments={payments} />}
      {button}
    </div>
  );
}
