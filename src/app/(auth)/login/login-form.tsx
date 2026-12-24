'use client';

import { useActionState, useState } from 'react';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { PasswordField } from '@/components/password-field';
import { SubmitButton } from '@/components/submit-button';
import { sendAction } from '@/components/use-form';
import type { ActionState } from '@/auth/action';
import { login } from './actions';

const send = (previous: ActionState, form: FormData) => sendAction(login, form, previous);

type Props = {
  next: string;
  /** Below the buttons of the public demo, which are what most visitors need. */
  isDemo: boolean;
};

export function LoginForm({ next, isDemo }: Props) {
  const [state, submit] = useActionState(send, { ok: false });
  const [username, setUsername] = useState('');
  return (
    <form action={submit} className="space-y-5">
      <FormError state={state} />
      <input type="hidden" name="next" value={next} />
      <TextField
        name="username"
        label="Username"
        required
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus={!isDemo}
        value={username}
        onChange={(event) => setUsername(event.target.value)}
      />
      <PasswordField
        name="password"
        label="Password"
        required
        autoComplete="current-password"
      />
      <SubmitButton variant={isDemo ? 'secondary' : 'primary'} pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
      <p className="text-small text-quiet">Forgot your password? Ask the owner.</p>
    </form>
  );
}
