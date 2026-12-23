'use client';

import { useState, useTransition } from 'react';
import type { ActionState } from '@/auth/action';
import { Button } from '@/components/button';
import { sendAction } from '@/components/use-form';

type Props<Input> = {
  action: (previous: ActionState, input: Input) => Promise<ActionState>;
  input: Input;
  onDone?: () => void;
  children: string;
};

/** One click and it is done. For what can be undone just as easily. */
export function ActionButton<Input>({ action, input, onDone, children }: Props<Input>) {
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  function send() {
    startTransition(async () => {
      const { ok, message } = await sendAction(action, input);
      setError(ok ? undefined : message);
      if (ok) onDone?.();
    });
  }
  return (
    <>
      <Button disabled={isPending} onClick={send}>
        {children}
      </Button>
      {error && (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
    </>
  );
}
