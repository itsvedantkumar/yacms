import { and, asc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, billItems, bills, patients, payments, users } from '@/db/schema';
import type { BillType } from '../bills/insert';
import type { PaymentMode } from '../bills/money';
import { correctedFrom } from '../bills/views';
import { signedPaise, sumPaise, total, withinDays } from './sums';

/** Payments minus refunds. */
type Collected = Record<`${PaymentMode}Paise`, number> & {
  totalPaise: number;
  /** Already taken off the other amounts. */
  refundedPaise: number;
};
type ListedBill = {
  billId: number;
  billNo: string;
  reason: string | null;
  /** Who gave the discount or cancelled the bill. */
  byName: string;
};
export type DayEnd = {
  staff: (Collected & { userId: number; name: string })[];
  totals: Collected;
  /** All that the totals add up, in the order it was taken. Refunds are below zero. */
  payments: (Pick<
    typeof payments.$inferSelect,
    | 'id'
    | 'receiptNo'
    | 'kind'
    | 'mode'
    | 'amountPaise'
    | 'reference'
    | 'billId'
    | 'admissionId'
    | 'createdAt'
  > & {
    correctedFrom: PaymentMode | null;
    patientName: string;
    /** Null for a deposit. */
    billNo: string | null;
    ipNo: string | null;
    byName: string;
  })[];
  /** Bills made on the day, without cancelled ones. */
  departments: {
    type: BillType;
    count: number;
    discountPaise: number;
    totalPaise: number;
  }[];
  /** Of the pharmacy and lab bills in the final bills of the day: not in the value of IPD. */
  linkedPaise: number;
  discounts: (ListedBill & { discountPaise: number })[];
  /** Cancelled on the day, whenever they were made. */
  cancelled: (ListedBill & { totalPaise: number })[];
};

/**
 * Money taken and bills made on one day in India. The owner gets everyone's; others
 * get the money they took themselves and the bills they made themselves.
 *
 * Money counts on the day it changes hands, so a deposit is not counted again when it
 * is billed, and a refund lowers the day it is given on.
 */
export async function dayEnd(
  db: Db,
  actor: Actor,
  { date }: { date: string }
): Promise<DayEnd> {
  assertCan(actor, 'report.own');
  const ownId = can(actor, 'report.all') ? undefined : actor.id;

  const takenToday = and(
    withinDays(payments.createdAt, date, date),
    ownId === undefined ? undefined : eq(payments.receivedBy, ownId)
  );
  const inMode = (mode: PaymentMode) => sumPaise(signedPaise, eq(payments.mode, mode));
  const staff = await db
    .select({
      userId: users.id,
      name: users.fullName,
      cashPaise: inMode('cash'),
      upiPaise: inMode('upi'),
      cardPaise: inMode('card'),
      bankPaise: inMode('bank'),
      totalPaise: sumPaise(signedPaise),
      refundedPaise: sumPaise(payments.amountPaise, eq(payments.kind, 'refund')),
    })
    .from(payments)
    .innerJoin(users, eq(users.id, payments.receivedBy))
    .where(takenToday)
    .groupBy(users.id)
    .orderBy(asc(users.fullName), asc(users.id));
  const entries = await db
    .select({
      id: payments.id,
      receiptNo: payments.receiptNo,
      kind: payments.kind,
      mode: payments.mode,
      amountPaise: sql<number>`${signedPaise}`.mapWith(Number),
      reference: payments.reference,
      billId: payments.billId,
      admissionId: payments.admissionId,
      createdAt: payments.createdAt,
      correctedFrom,
      patientName: patients.name,
      billNo: bills.billNo,
      ipNo: admissions.ipNo,
      byName: users.fullName,
    })
    .from(payments)
    .innerJoin(users, eq(users.id, payments.receivedBy))
    .innerJoin(patients, eq(patients.id, payments.patientId))
    .leftJoin(bills, eq(bills.id, payments.billId))
    .leftJoin(admissions, eq(admissions.id, payments.admissionId))
    .where(takenToday)
    .orderBy(asc(payments.createdAt), asc(payments.id));

  const ownBills = ownId === undefined ? undefined : eq(bills.createdBy, ownId);
  const madeToday = and(
    withinDays(bills.createdAt, date, date),
    eq(bills.status, 'issued'),
    ownBills
  );
  const billed = await db
    .select({
      type: bills.type,
      count: sql<number>`count(*)`.mapWith(Number),
      discountPaise: sumPaise(bills.discountPaise),
      totalPaise: sumPaise(bills.totalPaise),
    })
    .from(bills)
    .where(madeToday)
    .groupBy(bills.type)
    .orderBy(bills.type);
  // A final bill repeats the pharmacy and lab bills it settles, which count where and
  // when they were made.
  const [linked] = await db
    .select({ paise: sumPaise(billItems.amountPaise) })
    .from(billItems)
    .innerJoin(bills, eq(bills.id, billItems.billId))
    .where(and(madeToday, isNotNull(billItems.linkedBillId)));

  const discounts = await db
    .select({
      billId: bills.id,
      billNo: bills.billNo,
      discountPaise: bills.discountPaise,
      reason: bills.discountReason,
      byName: users.fullName,
    })
    .from(bills)
    .innerJoin(users, eq(users.id, bills.createdBy))
    .where(and(madeToday, gt(bills.discountPaise, 0)))
    .orderBy(asc(bills.id));
  const cancelled = await db
    .select({
      billId: bills.id,
      billNo: bills.billNo,
      totalPaise: bills.totalPaise,
      reason: bills.cancelReason,
      byName: users.fullName,
    })
    .from(bills)
    .innerJoin(users, eq(users.id, bills.cancelledBy))
    .where(and(withinDays(bills.cancelledAt, date, date), ownBills))
    .orderBy(asc(bills.cancelledAt));

  return {
    staff,
    totals: {
      cashPaise: total(staff, 'cashPaise'),
      upiPaise: total(staff, 'upiPaise'),
      cardPaise: total(staff, 'cardPaise'),
      bankPaise: total(staff, 'bankPaise'),
      totalPaise: total(staff, 'totalPaise'),
      refundedPaise: total(staff, 'refundedPaise'),
    },
    payments: entries,
    departments: billed.map((row) =>
      row.type === 'ipd' ? { ...row, totalPaise: row.totalPaise - linked!.paise } : row
    ),
    linkedPaise: linked!.paise,
    discounts,
    cancelled,
  };
}
