'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { admitPatient } from '@/services/admissions';
import { staySchema } from '../stay-schema';

export const admit = authedAction(
  'admission.manage',
  staySchema.extend({
    patientId: z.int({ error: 'Choose the patient.' }).positive(),
  }),
  async ({ db, actor, input }) => {
    const { admissionId } = await admitPatient(db, actor, input);
    redirect(`/ipd/${admissionId}`);
  }
);
