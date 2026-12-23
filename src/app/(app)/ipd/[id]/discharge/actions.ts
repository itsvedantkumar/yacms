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
import { dischargeAndBill } from '@/services/admissions';

export const discharge = authedAction(
  'bill.create.ipd',
  z.object({
    requestId: requestIdSchema,
    admissionId: idSchema,
    discount: optionalRupeesSchema,
    discountReason: z.string().max(300, 'Use at most 300 characters.'),
    payments: z.array(paymentSchema),
  }),
  async ({ db, actor, input: { discount, ...input } }) => {
    const { billId } = await dischargeAndBill(db, actor, {
      ...input,
      discountPaise: discount,
    });
    redirect(`/bills/${billId}`);
  }
);
