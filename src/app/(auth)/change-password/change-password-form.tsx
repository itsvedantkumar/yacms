'use client';

import { useActionState } from 'react';
import { FormError } from '@/components/form-error';
import { PasswordField } from '@/components/password-field';
import { SubmitButton } from '@/components/submit-button';
import { sendAction } from '@/components/use-form';
import type { ActionState } from '@/auth/action';
import { changePassword } from './actions';

const send = (previous: ActionState, form: FormData) =>
  sendAction(changePassword, form, previous);

export function ChangePasswordForm() {
  const [state, submit] = useActionState(send, { ok: false });
  const errors = state.fieldErrors;
  return (
    <form action={submit} className="space-y-5">
      <FormError state={state} />
      <PasswordField
        name="currentPassword"
        label="Current password"
        required
        autoComplete="current-password"
        error={errors?.currentPassword}
      />
      <PasswordField
        name="newPassword"
        label="New password"
        required
        autoComplete="new-password"
        hint="At least 10 characters, without your username in it."
        error={errors?.newPassword}
      />
      <PasswordField
        name="repeatPassword"
        label="New password again"
        required
        autoComplete="new-password"
        error={errors?.repeatPassword}
      />
      <SubmitButton>Save new password</SubmitButton>
    </form>
  );
}
