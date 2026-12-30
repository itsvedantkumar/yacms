'use client';

import { type ReactNode, useState } from 'react';
import type { ActionState } from '@/auth/action';
import { Button, TextButton } from './button';
import { Dialog, DialogButtons } from './dialog';
import { TextAreaField } from './field';
import { FormError } from './form-error';
import { SubmitButton } from './submit-button';
import { useForm } from './use-form';

type Props<Input> = {
  /** The button that opens the dialog. */
  trigger: string;
  /** For screen readers, where the same words stand beside several things. */
  triggerLabel?: string;
  /**
   * `quiet` where it repeats down a list, `secondary` where nothing is taken away, `text`
   * beside a link.
   */
  triggerVariant?: 'danger' | 'secondary' | 'quiet' | 'text';
  triggerClassName?: string;
  title: string;
  confirmLabel: string;
  /** A server action. A page can pass it straight from its `actions.ts`. */
  action: (previous: ActionState, input: Input) => Promise<ActionState>;
  /** What the action needs besides `reason`, such as the id. */
  input: Partial<Input>;
  /** Adds a reason box that must be filled in; it reaches the action as `reason`. */
  withReason?: boolean;
  /** What will happen. Named form fields in here are sent along. */
  children?: ReactNode;
};

/** For anything that cannot simply be undone. The button is off while it is sent. */
export function ConfirmDialog<Input>(props: Props<Input>) {
  const [isOpen, setIsOpen] = useState(false);
  const { trigger, triggerVariant = 'danger' } = props;
  const button = {
    'aria-label': props.triggerLabel,
    className: props.triggerClassName,
    onClick: () => setIsOpen(true),
  };
  return (
    <>
      {triggerVariant === 'text' ? (
        <TextButton {...button}>{trigger}</TextButton>
      ) : (
        <Button variant={triggerVariant} {...button}>
          {trigger}
        </Button>
      )}
      {isOpen && (
        <Dialog title={props.title} onClose={() => setIsOpen(false)}>
          <ConfirmForm {...props} onClose={() => setIsOpen(false)} />
        </Dialog>
      )}
    </>
  );
}

function ConfirmForm<Input>({
  action,
  input,
  withReason = false,
  confirmLabel,
  children,
  onClose,
}: Props<Input> & { onClose: () => void }) {
  const form = useForm(action, {
    getInput: (element) =>
      ({ ...input, ...Object.fromEntries(new FormData(element)) }) as Input,
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      {children}
      {withReason && (
        <TextAreaField
          label="Reason"
          name="reason"
          maxLength={300}
          error={form.errors.reason}
        />
      )}
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton variant="danger" isPending={form.isPending}>
          {confirmLabel}
        </SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
