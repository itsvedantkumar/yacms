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
import { createBill } from '@/services/bills';

/** The admission number, or `null` when the patient is not admitted now. */
export const findIpNo = authedAction(
  'bill.create.lab',
  z.object({ patientId: idSchema }),
  async ({ db, actor, input: { patientId } }) => {
    const admission = await getOpenAdmission(db, actor, patientId);
    return { data: { ipNo: admission?.ipNo ?? null } };
  }
);

export const saveLabBill = authedAction(
  'bill.create.lab',
  z.object({
    requestId: requestIdSchema,
    patientId: z.coerce.number({ error: 'Choose the patient.' }).int().positive(),
    testIds: z.array(idSchema).min(1, 'Choose at least one test.').max(100),
    doctorId: idSchema.optional(),
    prescriberName: z.string().trim().max(100, 'Use at most 100 characters.'),
    onIpdAccount: z.boolean(),
    discount: optionalRupeesSchema,
    discountReason: z.string().trim().max(300, 'Use at most 300 characters.'),
    payments: z.array(paymentSchema),
  }),
  async ({ db, actor, input: { testIds, discount, ...input } }) => {
    const { billId } = await createBill(db, actor, {
      ...input,
      type: 'lab',
      lines: testIds.map((serviceId) => ({ kind: 'lab_test', serviceId })),
      discountPaise: discount,
    });
    redirect(`/bills/${billId}`);
  }
);
