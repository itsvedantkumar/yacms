'use client';

import { useState } from 'react';
import { LinkButton } from '@/components/button';
import { FormError } from '@/components/form-error';
import { type PatientDraft, PatientFields } from '@/components/patients/patient-fields';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { savePatient } from './actions';

type Props = { patientId: number; initial: PatientDraft };

export function EditPatientForm({ patientId, initial }: Props) {
  const [draft, setDraft] = useState(initial);
  const form = useForm(savePatient, { getInput: () => ({ ...draft, patientId }) });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <PatientFields value={draft} onChange={setDraft} errors={form.errors} />
      <FormError state={form.state} />
      <div className="grid gap-2 pt-1 sm:grid-cols-2">
        <SubmitButton isPending={form.isPending}>Save changes</SubmitButton>
        <LinkButton href={`/patients/${patientId}`}>Go back</LinkButton>
      </div>
    </form>
  );
}
