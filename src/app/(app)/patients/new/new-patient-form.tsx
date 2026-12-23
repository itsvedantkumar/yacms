'use client';

import { useRouter } from 'next/navigation';
import type { PatientDraft } from '@/components/patients/patient-fields';
import { RegisterPatientForm } from '@/components/patients/register-patient-form';

/** Ends on the patient's page, where the next job starts. */
export function NewPatientForm({ initial }: { initial: Partial<PatientDraft> }) {
  const router = useRouter();
  return (
    <RegisterPatientForm
      initial={initial}
      onDone={({ id }) => router.push(`/patients/${id}`)}
    />
  );
}
