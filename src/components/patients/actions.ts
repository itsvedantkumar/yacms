'use server';

import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { createPatient, findDuplicates } from '@/services/patients';
import { type PatientHit, toPatientHit } from './patient-hit';
import { patientSchema } from './patient-schema';

type Registered =
  | { patient: PatientHit; duplicates?: undefined }
  /** Nothing is saved yet: one of these patients may be the same person. */
  | { patient?: undefined; duplicates: PatientHit[] };

const schema = patientSchema.and(
  /** The user has seen the patients that look the same. */
  z.object({ isSurelyNew: z.boolean() })
);

export const registerPatient = authedAction(
  'patient.create',
  schema,
  async ({ db, actor, input }): Promise<{ data: Registered }> => {
    const { isSurelyNew, ...patient } = input;
    if (!isSurelyNew) {
      const duplicates = await findDuplicates(db, actor, patient);
      if (duplicates.length > 0)
        return { data: { duplicates: duplicates.map(toPatientHit) } };
    }
    return { data: { patient: toPatientHit(await createPatient(db, actor, patient)) } };
  }
);
