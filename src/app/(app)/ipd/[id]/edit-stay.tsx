'use client';

import { useState } from 'react';
import { Button, TextButton } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { type DoctorOption, type StayDraft, StayFields } from '../stay-fields';
import { saveStay } from './actions';

type Props = { admissionId: number; initial: StayDraft; doctors: DoctorOption[] };

export function EditStay(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <TextButton className="mt-2 -mb-2" onClick={() => setIsOpen(true)}>
        Edit stay
      </TextButton>
      {isOpen && (
        <Dialog title="Edit stay" onClose={close}>
          <EditForm {...props} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

function EditForm({
  admissionId,
  initial,
  doctors,
  onClose,
}: Props & { onClose: () => void }) {
  const [draft, setDraft] = useState(initial);
  const form = useForm(saveStay, {
    getInput: () => ({ ...draft, admissionId }),
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <StayFields
        value={draft}
        onChange={setDraft}
        errors={form.errors}
        doctors={doctors}
      />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Save changes</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
