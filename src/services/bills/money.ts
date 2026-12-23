import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { paymentMode, payments } from '@/db/schema';
import { istDate, istDayRange } from '@/domain/dates';
import { ValidationError } from '@/domain/errors';
import { formatINR } from '@/domain/money';
import { nextNumber } from '../number-series';

export type PaymentMode = (typeof paymentMode.enumValues)[number];
export type PaymentInput = {
  mode: PaymentMode;
  amountPaise: number;
  reference?: string | null;
};

const CASH_LIMIT_PAISE = 2_00_000_00;

/** Payments minus refunds of the rows in the group. */
const netPaise = sql<number>`coalesce(sum(case ${payments.kind}
  when 'payment' then ${payments.amountPaise} else -${payments.amountPaise} end), 0)`.mapWith(
  Number
);

/** Deposits not yet on a final bill, minus refunds. Lock the patient first. */
export async function depositBalance(tx: Db, admissionId: number): Promise<number> {
  const [row] = await tx
    .select({ netPaise })
    .from(payments)
    .where(and(eq(payments.admissionId, admissionId), isNull(payments.billId)));
  return row!.netPaise;
}

export function assertAmount(amountPaise: number): void {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new ValidationError('Enter an amount above zero.', 'amount');
  }
}

export function assertWithinBalance(amountPaise: number, balancePaise: number): void {
  if (amountPaise > balancePaise) {
    const due = formatINR(Math.max(balancePaise, 0));
    throw new ValidationError(`Amount is more than the balance due (${due}).`, 'amount');
  }
}

/**
 * Refuses cash that would bring the patient's cash today, on this bill, or on this
 * admission with its final bill, to the legal limit. Lock the patient first.
 *
 * Cash given back no longer counts, so a wrong bill can be cancelled and made again.
 * It is taken off the bill or admission it was refunded on, and off earlier days
 * before today, so refunding old cash does not make room for more today.
 */
export async function assertCashAllowed(
  tx: Db,
  target: { patientId: number; billId: number | null; admissionId: number | null },
  cashPaise: number
): Promise<void> {
  if (cashPaise === 0) return;
  const { start, end } = istDayRange(istDate());
  const groups = await tx
    .select({
      billId: payments.billId,
      admissionId: payments.admissionId,
      heldPaise: netPaise,
      receivedTodayPaise: sql<number>`coalesce(sum(${payments.amountPaise}) filter (where
        ${eq(payments.kind, 'payment')}
        and ${gte(payments.createdAt, start)}
        and ${lt(payments.createdAt, end)}), 0)`.mapWith(Number),
    })
    .from(payments)
    .where(and(eq(payments.patientId, target.patientId), eq(payments.mode, 'cash')))
    .groupBy(payments.billId, payments.admissionId);

  let onTargetPaise = cashPaise;
  let todayPaise = cashPaise;
  for (const group of groups) {
    const heldPaise = Math.max(group.heldPaise, 0);
    // An admission's payments carry its id both as deposits and on the final bill.
    const isTarget =
      target.admissionId === null
        ? group.billId !== null && group.billId === target.billId
        : group.admissionId === target.admissionId;
    if (isTarget) onTargetPaise += heldPaise;
    todayPaise += Math.min(heldPaise, group.receivedTodayPaise);
  }
  if (Math.max(onTargetPaise, todayPaise) >= CASH_LIMIT_PAISE) {
    throw new ValidationError(
      'Cash of ₹2,00,000 or more from one patient is not allowed by income-tax rules. Take the rest by UPI, card or bank transfer.',
      'amount'
    );
  }
}

/** Writes the row and its receipt number. The caller keeps `bills.paid_paise` right. */
export async function insertPayment(
  tx: Db,
  actor: Actor,
  values: Pick<
    typeof payments.$inferInsert,
    | 'requestId'
    | 'kind'
    | 'mode'
    | 'amountPaise'
    | 'reference'
    | 'patientId'
    | 'billId'
    | 'admissionId'
    | 'reason'
  >
): Promise<{ paymentId: number; receiptNo: string }> {
  const createdAt = new Date();
  const receiptNo = await nextNumber(tx, 'RCP', createdAt);
  const [row] = await tx
    .insert(payments)
    .values({
      ...values,
      reference: values.reference?.trim() || null,
      receiptNo,
      receivedBy: actor.id,
      createdAt,
    })
    .returning({ id: payments.id });
  return { paymentId: row!.id, receiptNo };
}
