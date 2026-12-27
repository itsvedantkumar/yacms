'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import {
  idSchema,
  optionalRupeesSchema,
  rupeesSchema,
  textSchema,
} from '@/domain/form-schemas';
import { MAX_SITTING_PATIENTS, TIME_PATTERN } from '@/domain/sittings';
import {
  addSittings,
  createDoctor,
  removeSitting,
  setDoctorActive,
  updateDoctor,
  updateSitting,
} from '@/services/doctors';
import { optionalTextSchema, wholeNumberSchema } from '../form-schemas';

const SHARE = 'Enter a share from 0 to 100.';

const doctorSchema = z
  .object({
    doctorId: idSchema.optional(),
    name: textSchema("Enter the doctor's name."),
    speciality: textSchema('Enter the speciality, such as ENT.'),
    qualification: optionalTextSchema,
    registrationNo: optionalTextSchema,
    newFee: rupeesSchema,
    followUpFee: optionalRupeesSchema,
    followUpDays: wholeNumberSchema(0, 365),
    share: z
      .string()
      .trim()
      .regex(/^[\d.]+$/, SHARE)
      .transform((percent) => Math.round(Number(percent) * 100))
      .refine((shareBp) => shareBp <= 10_000, { error: SHARE }),
  })
  .transform(({ newFee, followUpFee, share, ...rest }) => ({
    ...rest,
    newFeePaise: newFee,
    followUpFeePaise: followUpFee,
    shareBp: share,
  }));

export const saveDoctor = authedAction(
  'settings.manage',
  doctorSchema,
  async ({ db, actor, input: { doctorId, ...details } }) => {
    if (doctorId === undefined) {
      redirect(`/settings/doctors/${await createDoctor(db, actor, details)}`);
    }
    await updateDoctor(db, actor, { ...details, doctorId });
    refresh();
  }
);

export const changeDoctorActive = authedAction(
  'settings.manage',
  z.object({ doctorId: idSchema, isActive: z.boolean() }),
  async ({ db, actor, input }) => {
    await setDoctorActive(db, actor, input);
    refresh();
  }
);

const timeSchema = z.string().regex(TIME_PATTERN, 'Enter a time.');
const hours = {
  startTime: timeSchema,
  endTime: timeSchema,
  maxPatients: wholeNumberSchema(1, MAX_SITTING_PATIENTS),
};

export const addWeeklySittings = authedAction(
  'settings.manage',
  z.object({
    ...hours,
    doctorId: idSchema,
    weekdays: z
      .array(z.coerce.number().int().min(0).max(6))
      .min(1, 'Choose at least one day.')
      .max(7),
  }),
  async ({ db, actor, input }) => {
    await addSittings(db, actor, input);
    refresh();
  }
);

export const changeSitting = authedAction(
  'settings.manage',
  z.object({ ...hours, sittingId: idSchema }),
  async ({ db, actor, input }) => {
    await updateSitting(db, actor, input);
    refresh();
  }
);

export const deleteSitting = authedAction(
  'settings.manage',
  z.object({ sittingId: idSchema }),
  async ({ db, actor, input }) => {
    await removeSitting(db, actor, input);
    refresh();
  }
);
