'use client';

import { useState } from 'react';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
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
      <Panel className="space-y-5">
        <PatientFields value={draft} onChange={setDraft} errors={form.errors} />
      </Panel>
      <FormError state={form.state} />
      <SubmitButton isPending={form.isPending} sticky>
        Save changes
      </SubmitButton>
    </form>
  );
}
