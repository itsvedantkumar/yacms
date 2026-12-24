'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import {
  idSchema,
  optionalRupeesSchema,
  paymentSchema,
  requestIdSchema,
} from '@/domain/form-schemas';
import { getOpenAdmission } from '@/services/admissions';
import { sellMedicines } from '@/services/stock';
import { quantitySchema } from '../../quantity';

/** Whether the chosen patient has an IPD account to put the bill on. */
export const findAdmission = authedAction(
  'bill.create.pharmacy',
  z.object({ patientId: idSchema }),
  async ({ db, actor, input }) => ({
    data: await getOpenAdmission(db, actor, input.patientId),
  })
);

export const makeSale = authedAction(
  'bill.create.pharmacy',
  z.object({
    requestId: requestIdSchema,
    patientId: z.number({ error: 'Choose the patient.' }),
    doctorId: idSchema.optional(),
    /** With the address, for the Schedule H1 register. */
    prescriberName: z.string().max(200, 'Use at most 200 characters.'),
    onIpdAccount: z.boolean(),
    lines: z
      .array(z.object({ medicineId: idSchema, qty: quantitySchema }))
      .min(1, 'Add at least one medicine.')
      .max(100, 'Use at most 100 medicines on one bill.'),
    discount: optionalRupeesSchema,
    discountReason: z.string().max(300, 'Use at most 300 characters.'),
    payments: z.array(paymentSchema),
    expectedTotalPaise: z.number().int(),
  }),
  async ({ db, actor, input: { discount, ...sale } }) => {
    const { changed, ...made } = await sellMedicines(db, actor, {
      ...sale,
      discountPaise: discount,
    });
    if (changed) return { data: { changed } };
    redirect(`/bills/${(made as { billId: number }).billId}`);
  }
);
