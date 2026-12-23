'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema, reasonSchema, requestIdSchema } from '@/domain/form-schemas';
import { MEDICINE_UNITS } from '@/domain/stock';
import { adjustStock, saveMedicine } from '@/services/stock';

const text = z.string().max(100, 'Use at most 100 characters.');

export const saveThisMedicine = authedAction(
  'stock.manage',
  z.object({
    medicineId: idSchema.optional(),
    name: text,
    manufacturer: text,
    unit: z.enum(MEDICINE_UNITS, 'Choose what it is counted in.'),
    reorderLevel: z
      .string()
      .trim()
      .regex(/^\d{0,6}$/, 'Enter a number, or 0.')
      .transform(Number),
    gstRateBp: z.coerce.number(),
    hsn: text,
    scheduleH1: z.boolean(),
    isActive: z.boolean(),
  }),
  async ({ db, actor, input }) => {
    const { medicineId } = await saveMedicine(db, actor, input);
    refresh();
    return { data: { medicineId } };
  }
);

export const correctStock = authedAction(
  'stock.manage',
  z.object({
    requestId: requestIdSchema,
    batchId: idSchema,
    direction: z.enum(['out', 'in']),
    // A whole batch can be more than one sale may have.
    qty: z
      .string()
      .trim()
      .regex(/^\d{1,7}$/, 'Enter a number.')
      .transform(Number),
    reason: reasonSchema,
  }),
  async ({ db, actor, input: { requestId, batchId, direction, qty, reason } }) => {
    const qtyDelta = direction === 'in' ? qty : -qty;
    await adjustStock(db, actor, { requestId, batchId, qtyDelta, reason });
    refresh();
  }
);
