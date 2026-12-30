'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema, paymentModeSchema, reasonSchema } from '@/domain/form-schemas';
import { whatsAppUrl } from '@/domain/messages';
import { formatINR } from '@/domain/money';
import {
  cancelBill,
  createShareLink,
  getBill,
  turnOffShareLinks,
} from '@/services/bills';

export const cancelThisBill = authedAction(
  'money.reverse',
  z.object({
    billId: idSchema,
    reason: reasonSchema,
    refundMode: paymentModeSchema.optional(),
  }),
  async ({ db, actor, input }) => {
    await cancelBill(db, actor, input);
    refresh();
  }
);

// 'patient.read' is only "any desk"; the service checks the bill's own type.
export const shareBill = authedAction(
  'patient.read',
  z.object({ billId: idSchema }),
  async ({ db, actor, input: { billId } }) => {
    const { bill, patient, seller } = await getBill(db, actor, billId);
    const { url } = await createShareLink(db, actor, billId);
    const message = `${seller.name}: receipt ${bill.billNo} for ${formatINR(bill.totalPaise)}. View: ${url}`;
    const whatsappUrl = patient.phone && whatsAppUrl(patient.phone, message);
    return { data: { url, whatsappUrl } };
  }
);

export const turnOffLinks = authedAction(
  'patient.read',
  z.object({ billId: idSchema }),
  async ({ db, actor, input }) => turnOffShareLinks(db, actor, input.billId)
);
