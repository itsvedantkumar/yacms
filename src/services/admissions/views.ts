import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  admissionCharges,
  admissions,
  bills,
  doctors,
  patients,
  payments,
  users,
} from '@/db/schema';
import { type BillLine, type ComputedBill, computeBill } from '@/domain/billing';
import { istDate } from '@/domain/dates';
import { NotFoundError } from '@/domain/errors';
import {
  loadSeller,
  type PatientSummary,
  patientSummary,
  type Seller,
} from '../bills/views';

type Bill = typeof bills.$inferSelect;

const stay = {
  id: admissions.id,
  ipNo: admissions.ipNo,
  room: admissions.room,
  admittedAt: admissions.admittedAt,
  doctorName: doctors.name,
  patient: patientSummary,
};
type StayRow = {
  id: number;
  ipNo: string;
  room: string | null;
  admittedAt: Date;
  doctorName: string;
  patient: PatientSummary;
};

export type AdmittedRow = StayRow & {
  /** The day of admission is day 1. */
  days: number;
  /** Null for a desk that may see who is admitted, but not the money. */
  money: { totalPaise: number; balancePaise: number } | null;
};

/** Everyone in a bed now, latest first. */
export async function listAdmitted(db: Db, actor: Actor): Promise<AdmittedRow[]> {
  assertCan(actor, 'admission.list');
  const rows = await db
    .select(stay)
    .from(admissions)
    .innerJoin(patients, eq(patients.id, admissions.patientId))
    .innerJoin(doctors, eq(doctors.id, admissions.doctorId))
    .where(eq(admissions.status, 'admitted'))
    .orderBy(desc(admissions.admittedAt), desc(admissions.id));
  const moneyOf = can(actor, 'admission.manage')
    ? await runningMoney(
        db,
        rows.map((row) => row.id)
      )
    : () => null;
  return rows.map((row) => ({
    ...row,
    days: daysBetween(row.admittedAt, new Date()),
    money: moneyOf(row.id),
  }));
}

export type DischargedRow = StayRow & {
  dischargedAt: Date;
  bill: Pick<Bill, 'id' | 'billNo' | 'status' | 'onIpdAccount'> &
    Pick<Bill, 'totalPaise' | 'paidPaise'> & { balancePaise: number };
};

/** Latest first. */
export async function listDischarged(
  db: Db,
  actor: Actor,
  { limit }: { limit: number }
): Promise<DischargedRow[]> {
  assertCan(actor, 'admission.manage');
  const rows = await db
    .select({
      ...stay,
      dischargedAt: sql<Date>`${admissions.dischargedAt}`.mapWith(
        admissions.dischargedAt
      ),
      bill: finalBill,
    })
    .from(admissions)
    .innerJoin(patients, eq(patients.id, admissions.patientId))
    .innerJoin(doctors, eq(doctors.id, admissions.doctorId))
    .innerJoin(bills, eq(bills.id, admissions.finalBillId))
    .orderBy(desc(admissions.dischargedAt), desc(admissions.id))
    .limit(limit);
  return rows.map((row) => ({ ...row, bill: withBalance(row.bill) }));
}

const finalBill = {
  id: bills.id,
  billNo: bills.billNo,
  status: bills.status,
  onIpdAccount: bills.onIpdAccount,
  totalPaise: bills.totalPaise,
  paidPaise: bills.paidPaise,
};
// The final bill of a stay is never a cancelled one: cancelling it reopens the stay.
const withBalance = <T extends Pick<Bill, 'totalPaise' | 'paidPaise'>>(bill: T) => ({
  ...bill,
  balancePaise: bill.totalPaise - bill.paidPaise,
});

/** Everything the page of a stay and its interim bill show. */
export type AdmissionView = {
  admission: typeof admissions.$inferSelect & { days: number };
  patient: PatientSummary;
  doctorName: string;
  /** In the order they were added, removed ones too. */
  charges: (typeof admissionCharges.$inferSelect & {
    amountPaise: number;
    removedByName: string | null;
  })[];
  accountBills: Pick<Bill, 'id' | 'billNo' | 'type' | 'totalPaise' | 'createdAt'>[];
  /** Deposits and their refunds; after discharge also the money on the final bill. */
  payments: (typeof payments.$inferSelect & { receivedByName: string })[];
  /** What the final bill would be made of now, for a live total with a discount. */
  lines: BillLine[];
  taxed: boolean;
  running: ComputedBill;
  depositsPaise: number;
  /** Below zero, deposits are left over. */
  balancePaise: number;
  finalBill: DischargedRow['bill'] | null;
  seller: Seller;
};

export async function getAdmission(
  db: Db,
  actor: Actor,
  admissionId: number
): Promise<AdmissionView> {
  assertCan(actor, 'admission.manage');
  const [row] = await db
    .select({
      admission: admissions,
      patient: patientSummary,
      doctorName: doctors.name,
      finalBill,
    })
    .from(admissions)
    .innerJoin(patients, eq(patients.id, admissions.patientId))
    .innerJoin(doctors, eq(doctors.id, admissions.doctorId))
    .leftJoin(bills, eq(bills.id, admissions.finalBillId))
    .where(eq(admissions.id, admissionId));
  if (!row) throw new NotFoundError('Admission not found.');
  const { admission } = row;

  const charges = await loadCharges(db, admissionId);
  const onAccount = await accountBills(db, admissionId);
  const paymentRows = await db
    .select({ payment: payments, receivedByName: users.fullName })
    .from(payments)
    .innerJoin(users, eq(users.id, payments.receivedBy))
    .where(eq(payments.admissionId, admissionId))
    .orderBy(asc(payments.id));
  const seller = await loadSeller(db, null);

  const taxed = Boolean(seller.gstin);
  const lines = [
    ...charges
      .filter((charge) => charge.removedAt === null)
      .map(({ amountPaise, gstRateBp }) => ({
        grossPaise: amountPaise,
        gstRateBp,
        discountable: true,
      })),
    ...onAccount.map(({ totalPaise }) => ({
      grossPaise: totalPaise,
      gstRateBp: 0,
      discountable: false,
    })),
  ];
  const running = computeBill(lines, 0, taxed);
  const depositsPaise = paymentRows.reduce(
    (sum, { payment: { kind, amountPaise } }) =>
      kind === 'refund' ? sum - amountPaise : sum + amountPaise,
    0
  );
  return {
    admission: {
      ...admission,
      days: daysBetween(admission.admittedAt, admission.dischargedAt ?? new Date()),
    },
    patient: row.patient,
    doctorName: row.doctorName,
    charges,
    accountBills: onAccount,
    payments: paymentRows.map(({ payment, receivedByName }) => ({
      ...payment,
      receivedByName,
    })),
    lines,
    taxed,
    running,
    depositsPaise,
    balancePaise: running.totalPaise - depositsPaise,
    finalBill: row.finalBill && withBalance(row.finalBill),
    seller,
  };
}

async function loadCharges(
  db: Db,
  admissionId: number
): Promise<AdmissionView['charges']> {
  const remover = alias(users, 'remover');
  const rows = await db
    .select({ charge: admissionCharges, removedByName: remover.fullName })
    .from(admissionCharges)
    .leftJoin(remover, eq(remover.id, admissionCharges.removedBy))
    .where(eq(admissionCharges.admissionId, admissionId))
    .orderBy(asc(admissionCharges.id));
  return rows.map(({ charge, removedByName }) => ({
    ...charge,
    amountPaise: charge.qty * charge.unitPricePaise,
    removedByName,
  }));
}

/**
 * The pharmacy and lab bills on the account of this stay. While it is open none of
 * them is settled, because cancelling a final bill frees them again.
 */
export function accountBills(
  db: Db,
  admissionId: number
): Promise<AdmissionView['accountBills']> {
  return db
    .select({
      id: bills.id,
      billNo: bills.billNo,
      type: bills.type,
      totalPaise: bills.totalPaise,
      createdAt: bills.createdAt,
    })
    .from(bills)
    .where(and(eq(bills.admissionId, admissionId), isOnAccount))
    .orderBy(asc(bills.id));
}
const isOnAccount = and(eq(bills.onIpdAccount, true), eq(bills.status, 'issued'));

/** Total so far, and what is left of it after the deposits, of many open stays. */
async function runningMoney(
  db: Db,
  ids: number[]
): Promise<(id: number) => NonNullable<AdmittedRow['money']>> {
  const charged = await db
    .select({
      id: admissionCharges.admissionId,
      paise: sumOf(
        sql`${admissionCharges.qty}::bigint * ${admissionCharges.unitPricePaise}`
      ),
    })
    .from(admissionCharges)
    .where(
      and(inArray(admissionCharges.admissionId, ids), isNull(admissionCharges.removedAt))
    )
    .groupBy(admissionCharges.admissionId);
  const onAccount = await db
    .select({ id: bills.admissionId, paise: sumOf(sql`${bills.totalPaise}`) })
    .from(bills)
    .where(and(inArray(bills.admissionId, ids), isOnAccount))
    .groupBy(bills.admissionId);
  const deposited = await db
    .select({
      id: payments.admissionId,
      paise: sumOf(sql`case ${payments.kind}
        when 'payment' then ${payments.amountPaise} else -${payments.amountPaise} end`),
    })
    .from(payments)
    .where(inArray(payments.admissionId, ids))
    .groupBy(payments.admissionId);

  const paiseOf = (rows: { id: number | null; paise: number }[], id: number) =>
    rows.find((row) => row.id === id)?.paise ?? 0;
  return (id) => {
    const grossPaise = paiseOf(charged, id) + paiseOf(onAccount, id);
    // Rounded to the rupee, like the final bill.
    const line = { grossPaise, gstRateBp: 0, discountable: false };
    const { totalPaise } = computeBill([line], 0, false);
    return { totalPaise, balancePaise: totalPaise - paiseOf(deposited, id) };
  };
}

/**
 * What each stay comes to: the total of its final bill, or the total so far of an open one.
 * A building block for other services, which check the permission.
 */
export async function stayTotals(
  db: Db,
  ids: number[]
): Promise<Map<number, { paise: number; isFinal: boolean }>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: admissions.id, finalPaise: bills.totalPaise })
    .from(admissions)
    .leftJoin(bills, eq(bills.id, admissions.finalBillId))
    .where(inArray(admissions.id, ids));
  const openIds = rows.filter((row) => row.finalPaise === null).map((row) => row.id);
  const moneyOf = openIds.length > 0 ? await runningMoney(db, openIds) : null;
  return new Map(
    rows.map(({ id, finalPaise }) => [
      id,
      finalPaise === null
        ? { paise: moneyOf!(id).totalPaise, isFinal: false }
        : { paise: finalPaise, isFinal: true },
    ])
  );
}

const sumOf = (value: ReturnType<typeof sql>) =>
  sql<number>`sum(${value})`.mapWith(Number);

/** Calendar days in India, counting both the first and the last. */
function daysBetween(from: Date, to: Date): number {
  return (Date.parse(istDate(to)) - Date.parse(istDate(from))) / 86_400_000 + 1;
}
