import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import { formatDay } from '@/components/format';
import type { Db } from '@/db/client';
import { appointments, billItems, bills } from '@/db/schema';
import { addToBill, canAddItems, ITEM_DAYS } from '@/domain/billing';
import { istDate } from '@/domain/dates';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from '../audit';
import { assertLines, type LineInput, priceLines } from './create';
import { type CreatedBill, documentTitle } from './insert';
import { lockBill, lockPatient } from './locks';
import {
  assertAmount,
  assertCashAllowed,
  assertWithinBalance,
  insertPayment,
  type PaymentInput,
} from './money';

export type AddLinesInput = {
  /** Made once per form, so that a double click adds the items once. */
  requestId: string;
  billId: number;
  lines: Extract<LineInput, { kind: 'service' | 'custom' }>[];
  payments: PaymentInput[];
};
export type AddedLines = CreatedBill & {
  /** What was collected with them. Null for a form sent again: its first answer stands. */
  taken: Pick<PaymentInput, 'mode' | 'amountPaise'>[] | null;
};

/**
 * Puts more items on the bill of an OPD visit and takes what is paid for them. The lines
 * and the discount it has are never changed.
 */
export async function addBillLines(
  db: Db,
  actor: Actor,
  input: AddLinesInput
): Promise<AddedLines> {
  assertCan(actor, 'bill.create.opd');
  assertLines(input.lines, ['service', 'custom']);

  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ patientId: bills.patientId })
      .from(bills)
      .where(eq(bills.id, input.billId));
    if (!found) throw new NotFoundError('Bill not found.');
    await lockPatient(tx, found.patientId);
    const bill = await lockBill(tx, input.billId);
    const { id: billId, billNo, patientId } = bill;

    const [earlier] = await tx
      .select({ billId: billItems.billId })
      .from(billItems)
      .where(eq(billItems.requestId, input.requestId))
      .limit(1);
    if (earlier && earlier.billId !== billId) {
      throw new ConflictError(
        'This form was already used. Open a new one and try again.'
      );
    }
    if (earlier) return { billId, billNo, taken: null };

    if (bill.type !== 'opd' || bill.appointmentId === null) {
      throw new ConflictError('Items can be added only to the bill of an OPD visit.');
    }
    if (bill.status === 'cancelled') throw new ConflictError('This bill is cancelled.');
    await assertInTime(tx, bill.appointmentId);

    const priced = await priceLines(tx, input.lines);
    const withTax = bill.taxed && priced.find((line) => line.gstRateBp > 0);
    if (withTax) {
      throw new ValidationError(
        `${withTax.description} carries GST, so it cannot be added to a bill that is already made. Make a bill without a visit for it.`,
        'lines'
      );
    }
    // An untaxed bill must not show a rate it does not charge.
    const lines = priced.map((line) => ({ ...line, gstRateBp: 0 }));
    const { lines: computed, ...sums } = addToBill(
      bill,
      lines.map((line) => ({ ...line, discountable: true })),
      bill.taxed
    );

    let paidPaise = 0;
    let cashPaise = 0;
    for (const { mode, amountPaise } of input.payments) {
      assertAmount(amountPaise);
      paidPaise += amountPaise;
      if (mode === 'cash') cashPaise += amountPaise;
    }
    if (paidPaise > 0) {
      assertWithinBalance(paidPaise, sums.totalPaise - bill.paidPaise);
      await assertCashAllowed(tx, { patientId, admissionId: null, billId }, cashPaise);
    }

    const old = await tx
      .select({ lineNo: billItems.lineNo, gstRateBp: billItems.gstRateBp })
      .from(billItems)
      .where(eq(billItems.billId, billId))
      .orderBy(asc(billItems.lineNo));
    const lastNo = old.at(-1)!.lineNo;
    const addedAt = new Date();
    await tx.insert(billItems).values(
      lines.map((line, i) => ({
        ...line,
        ...computed[i]!,
        billId,
        lineNo: lastNo + i + 1,
        addedAt,
        requestId: input.requestId,
      }))
    );
    await tx
      .update(bills)
      .set({
        ...sums,
        docTitle: documentTitle('opd', bill.sellerGstin, [...old, ...lines]),
        paidPaise: bill.paidPaise + paidPaise,
      })
      .where(eq(bills.id, billId));
    for (const payment of input.payments) {
      await insertPayment(tx, actor, {
        ...payment,
        kind: 'payment',
        requestId: randomUUID(),
        patientId,
        billId,
        admissionId: null,
      });
    }
    await logAudit(tx, actor, 'bill.add_items', 'bill', billId, {
      type: 'opd',
      addedPaise: sums.totalPaise - bill.totalPaise,
      totalPaise: sums.totalPaise,
      paidPaise,
    });
    return {
      billId,
      billNo,
      taken: input.payments.map(({ mode, amountPaise }) => ({ mode, amountPaise })),
    };
  });
}

/** Locks the visit too, so that it is not moved to another day meanwhile. */
async function assertInTime(tx: Db, appointmentId: number): Promise<void> {
  const [visit] = await tx
    .select({ date: appointments.date })
    .from(appointments)
    .where(eq(appointments.id, appointmentId))
    .for('no key update');
  const { date } = visit!;
  if (!canAddItems(date, istDate())) {
    throw new ConflictError(
      `This visit was on ${formatDay(date)}. Items can be added until ${ITEM_DAYS} days after it. Make a bill without a visit.`
    );
  }
}
