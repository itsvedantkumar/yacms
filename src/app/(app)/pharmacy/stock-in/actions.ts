'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema, requestIdSchema } from '@/domain/form-schemas';
import { receiveStock } from '@/services/stock';
import { batchShape } from './batch-schema';

const rowSchema = z
  .object({ medicineId: idSchema, ...batchShape })
  .transform(({ packMrp, ...row }) => ({ ...row, packMrpPaise: packMrp }));

export const saveDelivery = authedAction(
  'stock.manage',
  z.object({
    requestId: requestIdSchema,
    supplier: z.string().max(100, 'Use at most 100 characters.'),
    rows: z
      .array(rowSchema)
      .min(1, 'Choose at least one medicine.')
      .max(100, 'Save at most 100 medicines at once.'),
  }),
  async ({ db, actor, input }) => {
    const added = await receiveStock(db, actor, input);
    refresh();
    return { data: { added } };
  }
);
