import { and, eq } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, bills, patients, payments, users } from '@/db/schema';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { formatINR } from '@/domain/money';
import { logAudit } from '../audit';
import type { BillType } from './insert';
import { lockAdmission, lockBill, lockPatient } from './locks';
import {
  assertAmount,
  assertCashAllowed,
  assertWithinBalance,
  depositBalance,
  insertPayment,
  type PaymentInput,
  type PaymentMode,
} from './money';
import { loadSeller, type PatientSummary, patientSummary, type Seller } from './views';

/** Money for a bill, or a deposit (or its refund) for an admission; never both. */
export type MoneyTarget =
  | { billId: number; admissionId?: undefined }
  | { admissionId: number; billId?: undefined };

export type PaymentResult = { paymentId: number; receiptNo: string };

export async function recordPayment(
  db: Db,
  actor: Actor,
  input: MoneyTarget & PaymentInput & { requestId: string }
): Promise<PaymentResult> {
  return db.transaction(async (tx) => {
    const target = await findTarget(tx, input);
    assertCan(
      actor,
      target.billType ? `payment.take.${target.billType}` : 'admission.manage'
    );
    await lockPatient(tx, target.patientId);
    const earlier = await findPaymentByRequest(tx, input.requestId, 'payment', target);
    if (earlier) return earlier;

    const { mode, amountPaise, reference } = input;
    assertAmount(amountPaise);
    if (input.billId === undefined) {
      const admission = await lockAdmission(tx, input.admissionId);
      if (admission.status !== 'admitted') {
        throw new ConflictError(
          'This patient is already discharged. Take the payment on the final bill.'
        );
      }
    } else {
      const bill = await lockBill(tx, input.billId);
      if (bill.status === 'cancelled') throw new ConflictError('This bill is cancelled.');
      if (bill.onIpdAccount) {
        throw new ConflictError(
          'This bill is on an IPD account. It is paid with the final bill at discharge.'
        );
      }
      assertWithinBalance(amountPaise, bill.totalPaise - bill.paidPaise);
      await tx
        .update(bills)
        .set({ paidPaise: bill.paidPaise + amountPaise })
        .where(eq(bills.id, bill.id));
    }
    await assertCashAllowed(tx, target, mode === 'cash' ? amountPaise : 0);
    const payment = await insertPayment(tx, actor, {
      kind: 'payment',
      requestId: input.requestId,
      mode,
      amountPaise,
      reference,
      patientId: target.patientId,
      billId: target.billId,
      admissionId: target.admissionId,
    });
    // As asked for: with the stay of a final bill it would read as a deposit.
    await logAudit(tx, actor, 'payment.take', 'payment', payment.paymentId, {
      billId: input.billId,
      admissionId: input.admissionId,
      mode,
      amountPaise,
    });
    return payment;
  });
}

/**
 * What was really written down, for the message after it: a repeated request keeps the
 * first payment, also when the second one had another mode or amount. For the action that
 * just took the money and was allowed to.
 */
export function paymentsTaken(
  db: Db,
  of: { billId: number } | { paymentId: number }
): Promise<Pick<PaymentInput, 'mode' | 'amountPaise'>[]> {
  return db
    .select({ mode: payments.mode, amountPaise: payments.amountPaise })
    .from(payments)
    .where(
      and(
        eq(payments.kind, 'payment'),
        'billId' in of ? eq(payments.billId, of.billId) : eq(payments.id, of.paymentId)
      )
    )
    .orderBy(payments.id);
}

/** Gives money back: at most what was paid on the bill, or what is left of the deposit. */
export async function refundPayment(
  db: Db,
  actor: Actor,
  input: MoneyTarget & {
    requestId: string;
    mode: PaymentMode;
    amountPaise: number;
    reason: string;
  }
): Promise<PaymentResult> {
  assertCan(actor, 'money.reverse');
  const { mode, amountPaise } = input;
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError('Write the reason for the refund.', 'reason');
  assertAmount(amountPaise);

  return db.transaction(async (tx) => {
    const target = await findTarget(tx, input);
    await lockPatient(tx, target.patientId);
    const earlier = await findPaymentByRequest(tx, input.requestId, 'refund', target);
    if (earlier) return earlier;

    if (input.billId === undefined) {
      await lockAdmission(tx, input.admissionId);
      assertRefundable(amountPaise, await depositBalance(tx, input.admissionId));
    } else {
      const bill = await lockBill(tx, input.billId);
      assertRefundable(amountPaise, bill.paidPaise);
      await tx
        .update(bills)
        .set({ paidPaise: bill.paidPaise - amountPaise })
        .where(eq(bills.id, bill.id));
    }
    const refund = await insertPayment(tx, actor, {
      kind: 'refund',
      requestId: input.requestId,
      mode,
      amountPaise,
      reason,
      patientId: target.patientId,
      billId: target.billId,
      admissionId: target.admissionId,
    });
    await logAudit(tx, actor, 'payment.refund', 'payment', refund.paymentId, {
      billId: input.billId,
      admissionId: input.admissionId,
      mode,
      amountPaise,
    });
    return refund;
  });
}

function assertRefundable(amountPaise: number, paidPaise: number) {
  if (amountPaise > paidPaise) {
    throw new ValidationError(
      `Refund is more than the amount paid (${formatINR(paidPaise)}).`,
      'amount'
    );
  }
}

type Target = {
  patientId: number;
  billId: number | null;
  /** Also set for money on a final bill, so it stays with the stay it belongs to. */
  admissionId: number | null;
  billType: (typeof bills.$inferSelect)['type'] | null;
};

async function findTarget(tx: Db, input: MoneyTarget): Promise<Target> {
  if (input.billId === undefined) {
    const [admission] = await tx
      .select({ patientId: admissions.patientId })
      .from(admissions)
      .where(eq(admissions.id, input.admissionId));
    if (!admission) throw new NotFoundError('Admission not found.');
    return {
      patientId: admission.patientId,
      billId: null,
      admissionId: input.admissionId,
      billType: null,
    };
  }
  const [bill] = await tx
    .select({
      patientId: bills.patientId,
      billId: bills.id,
      admissionId: bills.admissionId,
      billType: bills.type,
    })
    .from(bills)
    .where(eq(bills.id, input.billId));
  if (!bill) throw new NotFoundError('Bill not found.');
  return bill;
}

/** The entry an earlier submit of the same form made, if any. */
async function findPaymentByRequest(
  tx: Db,
  requestId: string,
  kind: 'payment' | 'refund',
  target: Target
): Promise<PaymentResult | null> {
  const [row] = await tx.select().from(payments).where(eq(payments.requestId, requestId));
  if (!row) return null;
  // Money of an admission moves between deposit and final bill, so compare the stay.
  const sameTarget =
    target.admissionId === null
      ? row.billId === target.billId
      : row.admissionId === target.admissionId;
  if (row.kind !== kind || !sameTarget) {
    throw new ConflictError('This form was already used. Open a new one and try again.');
  }
  return { paymentId: row.id, receiptNo: row.receiptNo };
}

/** What a printed receipt or refund voucher shows. */
export type PaymentView = {
  payment: typeof payments.$inferSelect & { receivedByName: string };
  patient: PatientSummary;
  seller: Seller;
  /** Null for a deposit, like the number of the bill. */
  billType: BillType | null;
  billNo: string | null;
  ipNo: string | null;
};

export async function getPayment(
  db: Db,
  actor: Actor,
  paymentId: number
): Promise<PaymentView> {
  const [row] = await db
    .select({
      payment: payments,
      receivedByName: users.fullName,
      patient: patientSummary,
      bill: bills,
      ipNo: admissions.ipNo,
    })
    .from(payments)
    .innerJoin(users, eq(users.id, payments.receivedBy))
    .innerJoin(patients, eq(patients.id, payments.patientId))
    .leftJoin(bills, eq(bills.id, payments.billId))
    .leftJoin(admissions, eq(admissions.id, payments.admissionId))
    .where(eq(payments.id, paymentId));
  if (!row) throw new NotFoundError('Receipt not found.');
  const { payment, receivedByName, patient, bill, ipNo } = row;
  assertCan(actor, bill ? `bill.read.${bill.type}` : 'admission.manage');
  return {
    payment: { ...payment, receivedByName },
    patient,
    seller: await loadSeller(db, bill),
    billType: bill?.type ?? null,
    billNo: bill?.billNo ?? null,
    ipNo,
  };
}
