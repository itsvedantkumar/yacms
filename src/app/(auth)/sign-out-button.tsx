'use client';

import { useActionState } from 'react';
import { signOut } from './actions';

export function SignOutButton({ className }: { className?: string }) {
  const [state, submit, isPending] = useActionState(signOut, { ok: false });
  return (
    <form action={submit}>
      <button disabled={isPending} className={className}>
        Sign out
      </button>
      {state.message && <p role="alert">{state.message}</p>}
    </form>
  );
}
