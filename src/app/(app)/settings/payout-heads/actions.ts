'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema, textSchema } from '@/domain/form-schemas';
import {
  createPayoutHead,
  setPayoutHeadActive,
  updatePayoutHead,
} from '@/services/payouts';
import { checkboxSchema } from '../form-schemas';

const details = {
  name: textSchema('Enter the name.', 40),
  picksDoctor: checkboxSchema,
};

export const addPayoutHead = authedAction(
  'settings.manage',
  z.object(details),
  async ({ db, actor, input }) => {
    await createPayoutHead(db, actor, input);
    refresh();
    return { data: { name: input.name } };
  }
);

export const changePayoutHead = authedAction(
  'settings.manage',
  z.object({ ...details, headId: idSchema }),
  async ({ db, actor, input }) => {
    await updatePayoutHead(db, actor, input);
    refresh();
  }
);

export const changePayoutHeadActive = authedAction(
  'settings.manage',
  z.object({ headId: idSchema, isActive: z.boolean() }),
  async ({ db, actor, input }) => {
    await setPayoutHeadActive(db, actor, input);
    refresh();
  }
);
