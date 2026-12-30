'use client';

import Link from 'next/link';
import { useState } from 'react';
import { linkClass } from '@/components/button';
import { FormError } from '@/components/form-error';
import { Notice } from '@/components/notice';
import { OldBalance } from '@/components/old-balance';
import { Panel } from '@/components/panel';
import type { PatientHit } from '@/components/patients/patient-hit';
import { PatientPicker } from '@/components/patients/patient-picker';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { type DoctorOption, type StayDraft, StayFields } from '../stay-fields';
import { admit } from './actions';

type Props = {
  initialPatient: PatientHit | null;
  doctors: DoctorOption[];
  /** Who is admitted already, to say so before anything is typed. */
  openStays: { id: number; patientId: number }[];
};

export function AdmitForm({ initialPatient, doctors, openStays }: Props) {
  const [patient, setPatient] = useState(initialPatient);
  const onlyDoctor = doctors.length === 1 ? String(doctors[0]!.id) : '';
  const [draft, setDraft] = useState<StayDraft>({
    doctorId: onlyDoctor,
    room: '',
    attendantName: '',
    attendantPhone: '',
  });
  const form = useForm(admit, {
    getInput: () => ({
      // The server asks for the patient when there is none.
      patientId: patient?.id as number,
      ...draft,
    }),
  });
  const openStay = openStays.find((stay) => stay.patientId === patient?.id);

  return (
    <form onSubmit={form.onSubmit} className="page-blocks">
      <Panel className="space-y-5">
        <PatientPicker
          value={patient}
          onChange={setPatient}
          error={form.errors.patientId}
          autoFocus
        />
        {patient && <OldBalance key={patient.id} patientId={patient.id} />}
        {openStay && (
          <Notice>
            This patient is already admitted.{' '}
            <Link href={`/ipd/${openStay.id}`} className={linkClass}>
              Open the stay
            </Link>
          </Notice>
        )}
      </Panel>
      {!openStay && (
        <>
          <Panel title="Stay">
            <StayFields
              value={draft}
              onChange={setDraft}
              errors={form.errors}
              doctors={doctors}
              autoFocus={initialPatient ? (onlyDoctor ? 'room' : 'doctorId') : undefined}
            />
          </Panel>
          <FormError state={form.state} />
          <SubmitButton isPending={form.isPending} sticky>
            Admit patient
          </SubmitButton>
        </>
      )}
    </form>
  );
}
