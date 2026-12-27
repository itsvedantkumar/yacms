'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { ValidationError } from '@/domain/errors';
import { idSchema, requestIdSchema, rupeesSchema } from '@/domain/form-schemas';
import { parseExpiry } from '@/domain/stock';
import { receiveStock } from '@/services/stock';
import { quantitySchema } from '../quantity';

const text = z.string().max(100, 'Use at most 100 characters.');

const rowSchema = z
  .object({
    medicineId: idSchema,
    batchNo: text.trim().min(1, 'Enter the batch number.'),
    expiry: z.string().transform((typed, context) => {
      try {
        return parseExpiry(typed);
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        context.addIssue({ code: 'custom', message: error.message });
        return z.NEVER;
      }
    }),
    packs: quantitySchema,
    packSize: quantitySchema,
    packMrp: rupeesSchema,
  })
  .transform(({ packMrp, ...row }) => ({ ...row, mfgDate: null, packMrpPaise: packMrp }));

export const saveDelivery = authedAction(
  'stock.manage',
  z.object({
    requestId: requestIdSchema,
    supplier: text,
    rows: z
      .array(rowSchema)
      .min(1, 'Add at least one medicine.')
      .max(100, 'Save at most 100 medicines at once.'),
  }),
  async ({ db, actor, input }) => {
    const added = await receiveStock(db, actor, input);
    refresh();
    return { data: { added } };
  }
);
