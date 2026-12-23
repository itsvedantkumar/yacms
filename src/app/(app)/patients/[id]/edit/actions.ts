'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { patientSchema } from '@/components/patients/patient-schema';
import { idSchema } from '@/domain/form-schemas';
import { getPatient, updatePatient } from '@/services/patients';
import { isSameAge } from './draft';

export const savePatient = authedAction(
  'patient.update',
  patientSchema.and(z.object({ patientId: idSchema })),
  async ({ db, actor, input: { birth, ...details } }) => {
    const patient = await getPatient(db, actor, details.patientId);
    await updatePatient(db, actor, {
      ...details,
      birth: isSameAge(patient, birth) ? undefined : birth,
    });
    redirect(`/patients/${patient.id}`);
  }
);
