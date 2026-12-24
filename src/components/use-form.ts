'use client';

import {
  type FormEvent,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from 'react';
import { unstable_isUnrecognizedActionError, unstable_rethrow } from 'next/navigation';
import type { ActionState } from '@/auth/action';

type Action<Input, Data> = (
  previous: ActionState,
  input: Input
) => Promise<ActionState<Data>>;

/** Calls an action outside a form. Without an answer from the server it says so. */
export async function sendAction<Input, Data>(
  action: Action<Input, Data>,
  input: Input,
  previous: ActionState = { ok: false }
): Promise<ActionState<Data>> {
  try {
    return await action(previous, input);
  } catch (error) {
    // Moving to another page also arrives here.
    unstable_rethrow(error);
    if (unstable_isUnrecognizedActionError(error)) {
      return {
        ok: false,
        isOutdated: true,
        message:
          'The app was updated while this page was open. Nothing was saved. Reload the page and try again.',
      };
    }
    return {
      ok: false,
      message: 'The server did not answer. Check the internet connection and try again.',
    };
  }
}

type Options<Input, Data> = {
  /** Called at submit; the input the action expects. */
  getInput: (form: HTMLFormElement) => Input;
  /** After success. Not called when the action redirects. */
  onDone?: (data: Data | undefined) => void;
};

/**
 * Sends an object to a server action made with `authedAction`:
 *
 *   const form = useForm(saveVisit, { getInput: () => ({ requestId, patientId, lines }) });
 *   <form onSubmit={form.onSubmit}>
 *     <TextField label="Room" error={form.errors.room} … />
 *     <FormError state={form.state} />
 *     <SubmitButton isPending={form.isPending}>Save</SubmitButton>
 *
 * What was typed stays in the form when the action fails, and the first field with an
 * error gets the focus.
 */
export function useForm<Input, Data>(
  action: Action<Input, Data>,
  { getInput, onDone }: Options<Input, Data>
) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, submit, isPending] = useActionState<ActionState<Data>, Input>(
    async (previous, input) => {
      const next = await sendAction(action, input, previous);
      if (next.ok) onDone?.(next.data);
      return next;
    },
    { ok: false }
  );

  useEffect(() => {
    if (state.ok || !formRef.current) return;
    const invalid = [...formRef.current.querySelectorAll<HTMLElement>(INVALID)];
    // Some choices are cards on a laptop and a list on a phone; one of the two is hidden.
    invalid.find((control) => control.getClientRects().length > 0)?.focus();
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A dialog's form sits inside the page's form in React, though not in the page.
    event.stopPropagation();
    formRef.current = event.currentTarget;
    const input = getInput(event.currentTarget);
    startTransition(() => submit(input));
  }
  return { state, errors: state.fieldErrors ?? {}, isPending, onSubmit };
}

const INVALID =
  ':is(input, select, textarea)[aria-invalid="true"], [aria-invalid="true"] input';

/** One id per opened form. The server makes only one bill, payment or delivery for it. */
export function useRequestId(): string {
  return useState(() => crypto.randomUUID())[0];
}
