'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema } from '@/domain/form-schemas';
import { setLabStatus } from '@/services/lab';

export const moveLabBill = authedAction(
  'lab.status',
  z.object({ billId: idSchema, status: z.enum(['sample_taken', 'report_ready']) }),
  async ({ db, actor, input }) => {
    // Also when the step is refused: then this list was out of date.
    refresh();
    await setLabStatus(db, actor, input);
  }
);
