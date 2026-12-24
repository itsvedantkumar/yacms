'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema, rupeesSchema, textSchema } from '@/domain/form-schemas';
import { createService, setServiceActive, updateService } from '@/services/catalog';
import { checkboxSchema, optionalTextSchema } from '../form-schemas';

/** Ten lakh rupees: more than that is a slip of the finger. */
const MAX_PRICE_PAISE = 100_000_000;

const details = {
  name: textSchema('Enter the name.'),
  price: rupeesSchema.refine((paise) => paise > 0 && paise <= MAX_PRICE_PAISE, {
    error: 'Enter a price from ₹0.01 to ₹10,00,000.',
  }),
  isDoctorFee: checkboxSchema,
  // Only asked when the clinic has a GST number.
  gstRateBp: z.coerce.number().int().min(0).max(10_000).optional(),
  sac: optionalTextSchema.optional(),
};

export const addService = authedAction(
  'settings.manage',
  z.object({ ...details, dept: z.enum(['opd', 'ipd', 'lab']) }),
  async ({ db, actor, input: { price, ...input } }) => {
    await createService(db, actor, { ...input, pricePaise: price });
    refresh();
    return { data: { name: input.name } };
  }
);

export const changeService = authedAction(
  'settings.manage',
  z.object({ ...details, serviceId: idSchema }),
  async ({ db, actor, input: { price, ...input } }) => {
    await updateService(db, actor, { ...input, pricePaise: price });
    refresh();
  }
);

export const changeServiceActive = authedAction(
  'settings.manage',
  z.object({ serviceId: idSchema, isActive: z.boolean() }),
  async ({ db, actor, input }) => {
    await setServiceActive(db, actor, input);
    refresh();
  }
);
