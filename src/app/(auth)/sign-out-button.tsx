'use client';

import { type ReactNode, useActionState } from 'react';
import type { ActionState } from '@/auth/action';
import { sendAction } from '@/components/use-form';
import { signOut } from './actions';

const send = (previous: ActionState, form: FormData) =>
  sendAction(signOut, form, previous);

type Props = { className?: string; children: ReactNode };

export function SignOutButton({ className, children }: Props) {
  const [state, submit, isPending] = useActionState(send, { ok: false });
  return (
    <form action={submit}>
      <button disabled={isPending} className={className}>
        {children}
      </button>
      {state.message && <p role="alert">{state.message}</p>}
    </form>
  );
}
