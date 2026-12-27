'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { Notice } from '@/components/notice';
import { PasswordField } from '@/components/password-field';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { sign, type SummaryInput } from './actions';

export type Signer = { name: string; qualification: string | null };
type Props = {
  signer: Signer;
  /** The name and number of the patient, so that nobody signs for the wrong one. */
  patient: string;
  needsPassword: boolean;
  input: SummaryInput;
  onClose: () => void;
};

/** After the signature the paper takes the place of the form, and of this dialog with it. */
export function SignDialog({ signer, patient, needsPassword, input, onClose }: Props) {
  const [password, setPassword] = useState('');
  const form = useForm(sign, {
    getInput: () => ({ ...input, password }),
    // The paper comes in the place of the form, which was scrolled down to its buttons.
    onDone: () => window.scrollTo(0, 0),
  });
  const signingAs = [signer.name, signer.qualification].filter(Boolean).join(', ');
  return (
    <Dialog title="Sign this summary" onClose={onClose}>
      <form onSubmit={form.onSubmit} className="space-y-5">
        <div>
          <p className="font-semibold wrap-anywhere">{patient}</p>
          <p className="mt-1">
            Signing as {signingAs}. After signing it can be printed. A correction makes a
            new version that must be signed again.
          </p>
        </div>
        {!input.medicines.some(({ name }) => name.trim()) && (
          <Notice>No medicines to take home are written down.</Notice>
        )}
        {needsPassword && (
          <PasswordField
            label="Your password"
            autoFocus
            // Whoever finds the computer signed in must not find the password filled in.
            autoComplete="off"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={form.errors.password}
          />
        )}
        <FormError state={form.state} />
        <DialogButtons>
          <SubmitButton isPending={form.isPending} pendingLabel="Signing…">
            Sign summary
          </SubmitButton>
          <Button onClick={onClose}>Go back</Button>
        </DialogButtons>
      </form>
    </Dialog>
  );
}
