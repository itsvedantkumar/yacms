'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { takenForMessage } from '@/components/payments/taken';
import {
  idSchema,
  optionalRupeesSchema,
  paymentsSchema,
  reasonSchema,
  requestIdSchema,
  rupeesSchema,
} from '@/domain/form-schemas';
import {
  bookVisit,
  cancelAppointment,
  collectFee,
  followUpWindows,
  moveVisit,
  setDoctorAway,
} from '@/services/appointments';
import { addBillLines, createBill } from '@/services/bills';
import { AMOUNT_ERROR, DESCRIPTION_ERROR, NO_LINES_ERROR, QTY_ERROR } from './items';

const chosenIdSchema = (message: string) =>
  z.coerce.number({ error: message }).int().positive();

const lineSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('service'),
    serviceId: idSchema,
    qty: z.coerce
      .number({ error: QTY_ERROR })
      .int(QTY_ERROR)
      .min(1, QTY_ERROR)
      .max(9999, QTY_ERROR),
    doctorId: idSchema.optional(),
  }),
  z
    .object({
      kind: z.literal('custom'),
      description: z.string().trim().min(1, DESCRIPTION_ERROR).max(200),
      amount: rupeesSchema.refine((paise) => paise > 0, AMOUNT_ERROR),
    })
    .transform(({ amount, ...line }) => ({ ...line, amountPaise: amount })),
]);

const feeFields = {
  requestId: requestIdSchema,
  lines: z.array(lineSchema).max(100, 'Add at most 100 items at once.'),
  discount: optionalRupeesSchema,
  discountReason: z.string().max(300),
  payments: paymentsSchema,
};

export const bookThisVisit = authedAction(
  'appointment.manage',
  z.object({
    patientId: chosenIdSchema('Choose the patient.'),
    sittingId: chosenIdSchema('Choose a sitting.'),
    date: z.iso.date(),
    visitType: z.enum(['new', 'follow_up']),
    openedAt: z.iso.datetime().transform((text) => new Date(text)),
    /** False for "Book only". */
    withFee: z.boolean(),
    ...feeFields,
  }),
  async ({ db, actor, input }) => {
    const { patientId, sittingId, date, visitType, openedAt, withFee, ...fee } = input;
    const { appointmentId } = await bookVisit(db, actor, {
      ...{ patientId, sittingId, date, visitType, openedAt },
      fee: withFee ? { ...fee, discountPaise: fee.discount } : null,
    });
    redirect(`/opd/new?booked=${appointmentId}`);
  }
);

export const collectVisitFee = authedAction(
  'bill.create.opd',
  z.object({ appointmentId: idSchema, ...feeFields }),
  async ({ db, actor, input: { discount, ...input } }) => {
    const { billId } = await collectFee(db, actor, { ...input, discountPaise: discount });
    refresh();
    return { data: { billId, taken: await takenForMessage(db, { billId }) } };
  }
);

export const addVisitItems = authedAction(
  'bill.create.opd',
  z.object({
    billId: idSchema,
    requestId: requestIdSchema,
    lines: feeFields.lines.min(1, NO_LINES_ERROR),
    payments: feeFields.payments,
  }),
  async ({ db, actor, input }) => {
    const { billId, taken } = await addBillLines(db, actor, input);
    refresh();
    return { data: { billId, taken } };
  }
);

export const makeServicesBill = authedAction(
  'bill.create.opd',
  z.object({
    patientId: chosenIdSchema('Choose the patient.'),
    ...feeFields,
    lines: feeFields.lines.min(1, NO_LINES_ERROR),
  }),
  async ({ db, actor, input: { discount, ...input } }) => {
    const { billId } = await createBill(db, actor, {
      ...input,
      type: 'opd',
      discountPaise: discount,
    });
    redirect(`/bills/${billId}`);
  }
);

/** Also brings the places left up to date, for a form that has been open for a while. */
export const checkFollowUp = authedAction(
  'appointment.manage',
  z.object({ patientId: idSchema }),
  async ({ db, actor, input }) => {
    refresh();
    return { data: await followUpWindows(db, actor, input) };
  }
);

export const cancelVisit = authedAction(
  'appointment.manage',
  z.object({ appointmentId: idSchema, reason: reasonSchema }),
  async ({ db, actor, input }) => {
    await cancelAppointment(db, actor, input);
    refresh();
  }
);

export const moveThisVisit = authedAction(
  'appointment.manage',
  z.object({
    appointmentId: idSchema,
    sittingId: chosenIdSchema('Choose a sitting.'),
    date: z.iso.date(),
  }),
  async ({ db, actor, input }) => {
    const { appointmentId, movedFrom } = await moveVisit(db, actor, input);
    redirect(`/opd/new?booked=${appointmentId}&movedFrom=${movedFrom}`);
  }
);

export const changeDoctorAway = authedAction(
  'leave.manage',
  z.object({ doctorId: idSchema, date: z.iso.date(), isAway: z.boolean() }),
  async ({ db, actor, input }) => {
    await setDoctorAway(db, actor, input);
    refresh();
  }
);
