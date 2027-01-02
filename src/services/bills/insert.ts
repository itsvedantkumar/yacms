import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { billItems, bills, clinicSettings, payments } from '@/db/schema';
import { computeBill } from '@/domain/billing';
import { ConflictError, ValidationError } from '@/domain/errors';
import { logAudit } from '../audit';
import { nextNumber, type Series } from '../number-series';
import {
  assertAmount,
  assertCashAllowed,
  assertWithinBalance,
  depositBalance,
  insertPayment,
  type PaymentInput,
} from './money';

export type BillType = (typeof bills.$inferSelect)['type'];
export type CreatedBill = { billId: number; billNo: string };

/** A line with its price already read from the database, before discount and tax. */
export type PreparedLine = Omit<
  typeof billItems.$inferInsert,
  'billId' | 'lineNo' | 'discountPaise' | 'amountPaise' | 'taxablePaise' | 'taxPaise'
>;

export type PreparedBill = {
  requestId: string;
  patientId: number;
  doctorId?: number | null;
  prescriberName?: string | null;
  appointmentId?: number | null;
  lines: PreparedLine[];
  discountPaise: number;
  discountReason?: string | null;
  payments: PaymentInput[];
} & (
  | {
      type: Exclude<BillType, 'ipd'>;
      /** Set to put the bill on this admission's IPD account. */
      admissionId?: number | null;
    }
  /** The final bill of this admission. */
  | { type: 'ipd'; admissionId: number }
);

const SERIES = {
  opd: 'OPD',
  ipd: 'IPD',
  pharmacy: 'PH',
  lab: 'LAB',
} as const satisfies Record<BillType, Series>;

/** The bill an earlier submit of the same form made, if any. Lock the patient first. */
export async function findBillByRequest(
  tx: Db,
  request: {
    requestId: string;
    type: BillType;
    patientId: number;
    admissionId?: number | null;
  }
): Promise<CreatedBill | null> {
  const [bill] = await tx
    .select()
    .from(bills)
    .where(eq(bills.requestId, request.requestId));
  if (!bill) return null;
  if (
    bill.type !== request.type ||
    bill.patientId !== request.patientId ||
    (request.type === 'ipd' && bill.admissionId !== request.admissionId)
  ) {
    throw new ConflictError('This form was already used. Open a new one and try again.');
  }
  return { billId: bill.id, billNo: bill.billNo };
}

/**
 * Works out discount, tax and total and writes the bill, its lines and its payments, with
 * one entry in the audit log for all of it.
 *
 * For a final bill (`ipd`) it also takes in the admission's deposits as payments and
 * marks the bills in `linked_bill` lines as settled. Closing the admission is left to
 * the caller, and `cancelBill` undoes all of it.
 *
 * The caller holds the locks (see locks.ts) and has checked permission and prices.
 */
export async function insertBill(
  tx: Db,
  actor: Actor,
  prepared: PreparedBill
): Promise<CreatedBill> {
  const { type, patientId, admissionId = null, discountPaise } = prepared;
  const isFinal = type === 'ipd';
  const onIpdAccount = !isFinal && admissionId !== null;
  const discountReason = prepared.discountReason?.trim() || null;
  if (prepared.lines.length === 0) {
    throw new ValidationError('Add at least one item to the bill.', 'lines');
  }
  if (discountPaise > 0 && !discountReason) {
    throw new ValidationError('Write the reason for the discount.', 'discountReason');
  }

  const [settings] = await tx.select().from(clinicSettings);
  const sellerGstin =
    (type === 'pharmacy' ? settings!.pharmacyGstin : settings!.clinicGstin) || null;
  const exempt = type === 'pharmacy' && onIpdAccount && settings!.ipdMedicinesExempt;
  const taxed = sellerGstin !== null && !exempt;
  // An untaxed bill must not show a rate it does not charge.
  const lines = prepared.lines.map((line) => ({
    ...line,
    gstRateBp: taxed ? line.gstRateBp : 0,
  }));
  const { lines: computed, ...sums } = computeBill(
    lines.map((line) => ({ ...line, discountable: line.kind !== 'linked_bill' })),
    discountPaise,
    taxed
  );

  const depositsPaise = isFinal ? await depositBalance(tx, prepared.admissionId) : 0;
  let paidPaise = depositsPaise;
  let cashPaise = 0;
  for (const { mode, amountPaise } of prepared.payments) {
    assertAmount(amountPaise);
    paidPaise += amountPaise;
    if (mode === 'cash') cashPaise += amountPaise;
  }
  const paidNowPaise = paidPaise - depositsPaise;
  if (paidNowPaise > 0) {
    if (onIpdAccount) {
      throw new ValidationError(
        'A bill on an IPD account is paid at discharge, not now.',
        'amount'
      );
    }
    assertWithinBalance(paidNowPaise, sums.totalPaise - depositsPaise);
    // A new bill has no earlier cash of its own; the admission may have.
    await assertCashAllowed(tx, { patientId, admissionId, billId: null }, cashPaise);
  }

  const createdAt = new Date();
  const billNo = await nextNumber(tx, SERIES[type], createdAt);
  const [bill] = await tx
    .insert(bills)
    .values({
      ...sums,
      billNo,
      requestId: prepared.requestId,
      type,
      status: 'issued',
      docTitle: documentTitle(type, sellerGstin, lines),
      sellerGstin,
      taxed,
      patientId,
      doctorId: prepared.doctorId,
      prescriberName: prepared.prescriberName?.trim() || null,
      appointmentId: prepared.appointmentId,
      admissionId,
      onIpdAccount,
      labStatus: type === 'lab' ? 'sample_pending' : null,
      discountReason: discountPaise > 0 ? discountReason : null,
      paidPaise,
      createdBy: actor.id,
      createdAt,
    })
    .returning({ id: bills.id });
  const billId = bill!.id;
  await tx
    .insert(billItems)
    .values(
      lines.map((line, i) => ({ ...line, ...computed[i]!, billId, lineNo: i + 1 }))
    );

  if (isFinal) await takeInAdmission(tx, billId, prepared.admissionId, lines);
  for (const payment of prepared.payments) {
    await insertPayment(tx, actor, {
      ...payment,
      kind: 'payment',
      requestId: randomUUID(),
      patientId,
      billId,
      admissionId,
    });
  }
  await logAudit(tx, actor, 'bill.create', 'bill', billId, {
    type,
    totalPaise: sums.totalPaise,
    discountPaise,
    paidPaise,
  });
  return { billId, billNo };
}

async function takeInAdmission(
  tx: Db,
  billId: number,
  admissionId: number,
  lines: PreparedLine[]
) {
  await tx
    .update(payments)
    .set({ billId })
    .where(and(eq(payments.admissionId, admissionId), isNull(payments.billId)));
  const linkedIds = lines.flatMap((line) => line.linkedBillId ?? []);
  if (linkedIds.length > 0) {
    await tx
      .update(bills)
      .set({ settledInBillId: billId })
      .where(inArray(bills.id, linkedIds));
  }
}

export function documentTitle(
  type: BillType,
  sellerGstin: string | null,
  lines: { gstRateBp: number }[]
): string {
  if (!sellerGstin) return type === 'pharmacy' ? 'Cash Memo' : 'Bill cum Receipt';
  const taxedLines = lines.filter((line) => line.gstRateBp > 0).length;
  if (taxedLines === 0) return 'Bill of Supply';
  return taxedLines === lines.length ? 'Tax Invoice' : 'Invoice-cum-Bill of Supply';
}
