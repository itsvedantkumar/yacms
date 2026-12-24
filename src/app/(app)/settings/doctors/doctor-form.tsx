'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { DialogButtons } from '@/components/dialog';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { MoneyInput } from '@/components/money-input';
import { moneyText } from '@/components/money-text';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import type { Doctor } from '@/services/doctors';
import { SavedNote } from '../saved-note';
import { saveDoctor } from './actions';

type Props = {
  /** Left out for a new doctor; saving then opens the doctor's page. */
  doctor?: Doctor;
  onCancel?: () => void;
};

export function DoctorForm({ doctor, onCancel }: Props) {
  const [newFee, setNewFee] = useState(doctor ? moneyText(doctor.newFeePaise) : '');
  const [followUpFee, setFollowUpFee] = useState(
    moneyText(doctor?.followUpFeePaise ?? 0)
  );
  const [isSaved, setIsSaved] = useState(false);
  const form = useForm(saveDoctor, {
    getInput: (element) => {
      const input = new FormData(element);
      input.set('newFee', newFee);
      input.set('followUpFee', followUpFee);
      if (doctor) input.set('doctorId', String(doctor.id));
      return input;
    },
    onDone: () => setIsSaved(true),
  });
  const { errors } = form;
  return (
    <form
      onSubmit={form.onSubmit}
      onChange={() => setIsSaved(false)}
      className="space-y-5"
    >
      <TextField
        label="Name"
        name="name"
        hint="As it should stand on the receipt, with Dr in front."
        autoCapitalize="words"
        maxLength={100}
        defaultValue={doctor?.name}
        error={errors.name}
      />
      <TextField
        label="Speciality"
        name="speciality"
        autoCapitalize="words"
        maxLength={100}
        defaultValue={doctor?.speciality}
        error={errors.speciality}
      />
      <div className="grid grid-cols-2 items-start gap-x-3 gap-y-5">
        <MoneyInput
          label="New visit fee"
          value={newFee}
          onChange={setNewFee}
          error={errors.newFee}
        />
        <TextField
          label="Doctor's share %"
          name="share"
          inputMode="decimal"
          maxLength={6}
          defaultValue={doctor && doctor.shareBp / 100}
          error={errors.share}
        />
        <MoneyInput
          label="Follow-up fee"
          value={followUpFee}
          onChange={setFollowUpFee}
          error={errors.followUpFee}
          hint="0 makes it free."
        />
        <TextField
          label="Follow-up days"
          name="followUpDays"
          inputMode="numeric"
          maxLength={3}
          defaultValue={doctor?.followUpDays ?? 7}
          error={errors.followUpDays}
          hint="Counted from the new visit."
        />
      </div>
      {/* Last, so that Tab goes from one fact that is needed to the next. */}
      <TextField
        label="Qualification"
        name="qualification"
        optional
        maxLength={100}
        defaultValue={doctor?.qualification ?? ''}
        error={errors.qualification}
      />
      <TextField
        label="Registration no."
        name="registrationNo"
        optional
        maxLength={100}
        defaultValue={doctor?.registrationNo ?? ''}
        error={errors.registrationNo}
      />
      <FormError state={form.state} />
      {doctor ? (
        <>
          <SavedNote isShown={isSaved} />
          {/* The main button is that of an open sitting, beside this form. */}
          <SubmitButton variant="secondary" isPending={form.isPending}>
            Save details
          </SubmitButton>
          <p className="text-small text-quiet">
            A new fee or share counts from the next bill. Earlier bills do not change.
          </p>
        </>
      ) : (
        <DialogButtons>
          <SubmitButton isPending={form.isPending}>Save and add sittings</SubmitButton>
          <Button onClick={onCancel}>Go back</Button>
        </DialogButtons>
      )}
    </form>
  );
}
