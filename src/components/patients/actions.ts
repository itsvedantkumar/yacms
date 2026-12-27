'use server';

import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema } from '@/domain/form-schemas';
import { markReviewAsked } from '@/services/appointments';
import { createPatient, findDuplicates, markWelcomed } from '@/services/patients';
import { formatClock } from '../format';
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

// These two do not refresh the page, which would take away the button just pressed.
export const welcomePatient = authedAction(
  'patient.create',
  z.object({ patientId: idSchema }),
  async ({ db, actor, input }) => ({
    data: await markWelcomed(db, actor, input.patientId),
    message: 'If nothing opened, press again.',
  })
);

export const askForReview = authedAction(
  'appointment.manage',
  z.object({ visitId: idSchema }),
  async ({ db, actor, input }) => ({
    data: await markReviewAsked(db, actor, input.visitId),
    message: `Review asked ${formatClock(new Date())}. If nothing opened, press again.`,
  })
);
