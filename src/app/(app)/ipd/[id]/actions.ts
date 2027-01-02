'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema, reasonSchema, rupeesSchema } from '@/domain/form-schemas';
import { formatINR } from '@/domain/money';
import {
  addCharge,
  removeCharge,
  repeatCharges,
  updateStay,
} from '@/services/admissions';
import { removePayoutSplit, savePayoutSplit } from '@/services/payouts';
import { staySchema } from '../stay-schema';

const chargeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('service'),
    admissionId: idSchema,
    serviceId: z.coerce.number().int().positive('Choose the service.'),
    qty: z.coerce.number({ error: 'Enter 1 to 9999.' }),
    doctorId: idSchema.optional(),
  }),
  z
    .object({
      kind: z.literal('other'),
      admissionId: idSchema,
      description: z.string().trim().max(200, 'Use at most 200 characters.'),
      amount: rupeesSchema,
    })
    .transform(({ amount, ...rest }) => ({ ...rest, amountPaise: amount })),
]);

export const saveCharge = authedAction(
  'admission.manage',
  chargeSchema,
  async ({ db, actor, input }) => {
    const { description, amountPaise } = await addCharge(db, actor, input);
    refresh();
    return { message: `Added: ${description}, ${formatINR(amountPaise)}.` };
  }
);

export const saveRepeatedCharges = authedAction(
  'admission.manage',
  z.object({
    admissionId: idSchema,
    newestChargeId: idSchema,
    chargeIds: z.array(idSchema).max(1000),
  }),
  async ({ db, actor, input }) => {
    // Also when it is refused, because then the list on the screen is old.
    refresh();
    const { count, amountPaise } = await repeatCharges(db, actor, input);
    const charges = count === 1 ? '1 charge' : `${count} charges`;
    return { message: `Added ${charges}, ${formatINR(amountPaise)}.` };
  }
);

export const saveStay = authedAction(
  'admission.manage',
  staySchema.extend({ admissionId: idSchema }),
  async ({ db, actor, input }) => {
    await updateStay(db, actor, input);
    refresh();
  }
);

export const removeThisCharge = authedAction(
  'admission.manage',
  z.object({ chargeId: idSchema, reason: reasonSchema }),
  async ({ db, actor, input }) => {
    await removeCharge(db, actor, input);
    refresh();
  }
);

const payoutRowSchema = z
  .object({
    headId: z.coerce.number().int().positive('Choose the head.'),
    doctorId: idSchema.optional(),
    amount: rupeesSchema,
  })
  .transform(({ amount, ...rest }) => ({ ...rest, amountPaise: amount }));

export const savePayout = authedAction(
  'payout.enter',
  z.object({
    admissionId: idSchema,
    rows: z
      .array(payoutRowSchema)
      .min(1, 'Add at least one row.')
      .max(20, 'Use at most 20 rows.'),
  }),
  async ({ db, actor, input }) => {
    await savePayoutSplit(db, actor, input);
    refresh();
  }
);

export const removePayout = authedAction(
  'payout.change',
  z.object({ admissionId: idSchema }),
  async ({ db, actor, input }) => {
    await removePayoutSplit(db, actor, input);
    refresh();
  }
);
