'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import {
  idSchema,
  reasonSchema,
  requestIdSchema,
  textSchema,
} from '@/domain/form-schemas';
import { MEDICINE_UNITS } from '@/domain/stock';
import {
  addMedicineWithStock,
  adjustStock,
  saveMedicine,
  setBatchMfgDate,
} from '@/services/stock';
import { batchShape, mfgDateSchema } from '../stock-in/batch-schema';

const text = z.string().max(100, 'Use at most 100 characters.');

const medicineShape = {
  name: textSchema('Enter the name of the medicine.'),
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
};

export const saveThisMedicine = authedAction(
  'stock.manage',
  z.object({ medicineId: idSchema.optional(), ...medicineShape }),
  async ({ db, actor, input }) => {
    const { medicineId } = await saveMedicine(db, actor, input);
    refresh();
    return { data: { medicineId } };
  }
);

export const addNewMedicine = authedAction(
  'stock.manage',
  z.object({
    requestId: requestIdSchema,
    supplier: text,
    ...medicineShape,
    ...batchShape,
  }),
  async ({ db, actor, input }) => {
    const { requestId, supplier, batchNo, mfgDate, expiry, ...rest } = input;
    const { packs, packSize, packMrp: packMrpPaise, ...medicine } = rest;
    const { medicineId } = await addMedicineWithStock(db, actor, {
      ...{ requestId, medicine, supplier },
      row: { batchNo, mfgDate, expiry, packs, packSize, packMrpPaise },
    });
    redirect(`/pharmacy/medicines/${medicineId}`);
  }
);

export const saveMfgDate = authedAction(
  'stock.manage',
  z.object({ batchId: idSchema, mfgDate: mfgDateSchema }),
  async ({ db, actor, input }) => {
    await setBatchMfgDate(db, actor, input);
    refresh();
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
