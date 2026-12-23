'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/auth/action';
import { sendAction } from '@/components/use-form';
import { signOut } from './actions';

const send = (previous: ActionState, form: FormData) =>
  sendAction(signOut, form, previous);

export function SignOutButton({ className }: { className?: string }) {
  const [state, submit, isPending] = useActionState(send, { ok: false });
  return (
    <form action={submit}>
      <button disabled={isPending} className={className}>
        Sign out
      </button>
      {state.message && <p role="alert">{state.message}</p>}
    </form>
  );
}
