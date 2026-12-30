'use client';

import { useActionState } from 'react';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import { PasswordField } from '@/components/password-field';
import { SubmitButton } from '@/components/submit-button';
import { sendAction } from '@/components/use-form';
import type { ActionState } from '@/auth/action';
import { changePassword } from './actions';

const send = (previous: ActionState, form: FormData) =>
  sendAction(changePassword, form, previous);

/** `isPage`: on a `Page`, which has no card of its own around the form. */
export function ChangePasswordForm({ isPage = false }: { isPage?: boolean }) {
  const [state, submit] = useActionState(send, { ok: false });
  const errors = state.fieldErrors;
  const fields = (
    <>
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
    </>
  );
  return (
    <form action={submit} className={isPage ? 'page-blocks' : 'space-y-5'}>
      {isPage ? <Panel className="space-y-5">{fields}</Panel> : fields}
      <FormError state={state} />
      <SubmitButton sticky={isPage}>Save new password</SubmitButton>
    </form>
  );
}
