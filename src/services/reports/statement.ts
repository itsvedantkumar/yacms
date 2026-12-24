import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  admissionCharges,
  admissions,
  billItems,
  bills,
  billType,
  payments,
} from '@/db/schema';
import { computeBill } from '@/domain/billing';
import { istDate } from '@/domain/dates';
import { type BillRow, depositBalance, listBills } from '../bills';
import type { BillType } from '../bills/insert';
import { loadSeller, type Seller } from '../bills/views';
import { patientBalance } from '../patient-history';
import { getPatient, type Patient } from '../patients';
import { signedPaise, sumPaise, total, withinDays } from './sums';

type CurrentAdmission = {
  id: number;
  ipNo: string;
  admittedAt: Date;
  chargesPaise: number;
  /** Pharmacy and lab bills waiting for the final bill. */
  onAccountPaise: number;
  /** To the rupee, as the final bill will be. */
  roundOffPaise: number;
  depositsPaise: number;
  /** Below zero when the deposits are more than the charges so far. */
  balancePaise: number;
};
export type Statement = {
  patient: Patient;
  seller: Seller;
  /** `linkedPaise` is the part of a final bill that repeats pharmacy and lab bills. */
  bills: (BillRow & { linkedPaise: number })[];
  /** Refunds have an amount below zero. A deposit has no bill yet. */
  payments: (Pick<
    typeof payments.$inferSelect,
    'id' | 'receiptNo' | 'kind' | 'mode' | 'amountPaise' | 'createdAt'
  > & { billNo: string | null; ipNo: string | null })[];
  /** Adds up to `billedPaise`, with nothing counted twice. */
  departments: { type: BillType; totalPaise: number }[];
  billedPaise: number;
  paidPaise: number;
  /** Of the bills listed. Below zero is money to give back. */
  balancePaise: number;
  /** Of all the patient's bills, whatever the days. */
  totalDuePaise: number;
  /** As it stands now, so it is not on a statement of days gone by. */
  admission: CurrentAdmission | null;
};

/** Everything one patient was billed and paid, all of it or between two days. */
export async function statement(
  db: Db,
  actor: Actor,
  { patientId, from, to }: { patientId: number; from?: string; to?: string }
): Promise<Statement> {
  assertCan(actor, 'statement.read');
  const patient = await getPatient(db, actor, patientId);

  const newestFirst = await listBills(db, actor, {
    patientId,
    fromDate: from,
    toDate: to,
    // A statement with bills missing would be wrong, so there is no real limit.
    limit: 2 ** 31 - 1,
  });
  const linked = await linkedAmounts(db, { patientId, from, to });
  const billRows = newestFirst.reverse().map((bill) => ({
    ...bill,
    linkedPaise: total(
      linked.filter((line) => line.billId === bill.id),
      'paise'
    ),
  }));

  const entries = await db
    .select({
      id: payments.id,
      receiptNo: payments.receiptNo,
      kind: payments.kind,
      mode: payments.mode,
      amountPaise: sql<number>`${signedPaise}`.mapWith(Number),
      createdAt: payments.createdAt,
      billNo: bills.billNo,
      ipNo: admissions.ipNo,
    })
    .from(payments)
    .leftJoin(bills, eq(bills.id, payments.billId))
    .leftJoin(admissions, eq(admissions.id, payments.admissionId))
    .where(
      and(eq(payments.patientId, patientId), withinDays(payments.createdAt, from, to))
    )
    .orderBy(asc(payments.createdAt), asc(payments.id));

  // Bills on an IPD account count once the final bill has them, each as what it is.
  const owed = billRows.filter((b) => b.status === 'issued' && !b.onIpdAccount);
  const departments = billType.enumValues
    .map((type) => {
      const ofType = owed.filter((bill) => bill.type === type);
      const repeated = linked.filter((line) => line.type === type);
      const totalPaise =
        total(ofType, 'totalPaise') -
        total(ofType, 'linkedPaise') +
        total(repeated, 'paise');
      return { type, totalPaise };
    })
    .filter(({ totalPaise }) => totalPaise > 0);

  return {
    patient,
    seller: await loadSeller(db, null),
    bills: billRows,
    payments: entries,
    departments,
    billedPaise: total(owed, 'totalPaise'),
    paidPaise: total(owed, 'paidPaise'),
    balancePaise: total(owed, 'balancePaise'),
    totalDuePaise: await patientBalance(db, actor, patientId),
    admission: to && to < istDate() ? null : await currentAdmission(db, patientId),
  };
}

/** What each final bill in the period repeats, by the kind of bill it repeats. */
async function linkedAmounts(
  db: Db,
  { patientId, from, to }: { patientId: number; from?: string; to?: string }
) {
  const settled = alias(bills, 'settled');
  return db
    .select({
      billId: bills.id,
      type: settled.type,
      paise: sumPaise(billItems.amountPaise),
    })
    .from(billItems)
    .innerJoin(bills, eq(bills.id, billItems.billId))
    .innerJoin(settled, eq(settled.id, billItems.linkedBillId))
    .where(
      and(
        eq(bills.patientId, patientId),
        eq(bills.status, 'issued'),
        withinDays(bills.createdAt, from, to)
      )
    )
    .groupBy(bills.id, settled.type);
}

async function currentAdmission(
  db: Db,
  patientId: number
): Promise<CurrentAdmission | null> {
  const [admission] = await db
    .select({
      id: admissions.id,
      ipNo: admissions.ipNo,
      admittedAt: admissions.admittedAt,
    })
    .from(admissions)
    .where(and(eq(admissions.patientId, patientId), eq(admissions.status, 'admitted')));
  if (!admission) return null;

  const [charges] = await db
    .select({
      paise: sumPaise(sql`${admissionCharges.qty} * ${admissionCharges.unitPricePaise}`),
    })
    .from(admissionCharges)
    .where(
      and(
        eq(admissionCharges.admissionId, admission.id),
        isNull(admissionCharges.removedAt)
      )
    );
  const [onAccount] = await db
    .select({ paise: sumPaise(bills.totalPaise) })
    .from(bills)
    .where(
      and(
        eq(bills.admissionId, admission.id),
        eq(bills.onIpdAccount, true),
        eq(bills.status, 'issued')
      )
    );
  const depositsPaise = await depositBalance(db, admission.id);
  const grossPaise = charges!.paise + onAccount!.paise;
  const line = { grossPaise, gstRateBp: 0, discountable: false };
  const { roundOffPaise, totalPaise } = computeBill([line], 0, false);
  return {
    ...admission,
    chargesPaise: charges!.paise,
    onAccountPaise: onAccount!.paise,
    roundOffPaise,
    depositsPaise,
    balancePaise: totalPaise - depositsPaise,
  };
}
