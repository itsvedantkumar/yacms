'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import {
  idSchema,
  paymentSchema,
  paymentModeSchema,
  reasonSchema,
  requestIdSchema,
  rupeesSchema,
} from '@/domain/form-schemas';
import { correctPaymentMode, recordPayment, refundPayment } from '@/services/bills';
import { takenForMessage } from './taken';

/** Money for a bill, or a deposit for an admission. */
const targetSchema = z.union([
  z.object({ billId: idSchema }),
  z.object({ admissionId: idSchema }),
]);

// 'patient.read' is only "any desk". Which desk may take money for this bill or
// admission depends on the record, and the service checks that.
export const takePayment = authedAction(
  'patient.read',
  z.object({
    requestId: requestIdSchema,
    target: targetSchema,
    payments: z.array(paymentSchema).length(1, 'Enter the amount received.'),
  }),
  async ({ db, actor, input: { requestId, target, payments } }) => {
    const payment = { ...target, ...payments[0]!, requestId };
    const { paymentId } = await recordPayment(db, actor, payment);
    refresh();
    return { data: { taken: await takenForMessage(db, { paymentId }) } };
  }
);

export const correctMode = authedAction(
  'money.reverse',
  z.object({ paymentId: idSchema, mode: paymentModeSchema, reason: reasonSchema }),
  async ({ db, actor, input }) => {
    await correctPaymentMode(db, actor, input);
    refresh();
  }
);

export const refundMoney = authedAction(
  'money.reverse',
  z.object({
    requestId: requestIdSchema,
    target: targetSchema,
    mode: paymentModeSchema,
    amount: rupeesSchema,
    reason: reasonSchema,
  }),
  async ({ db, actor, input: { target, amount, ...refund } }) => {
    await refundPayment(db, actor, {
      ...target,
      ...refund,
      amountPaise: amount,
    });
    refresh();
  }
);
