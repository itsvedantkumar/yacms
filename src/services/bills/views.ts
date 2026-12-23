import { and, asc, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  admissions,
  appointments,
  auditLog,
  billItems,
  bills,
  billType,
  clinicSettings,
  doctors,
  patients,
  payments,
  users,
} from '@/db/schema';
import { istDayRange } from '@/domain/dates';
import { NotFoundError } from '@/domain/errors';
import type { BillType } from './insert';
import type { PaymentMode } from './money';

type Bill = typeof bills.$inferSelect;

export const patientSummary = {
  id: patients.id,
  uhid: patients.uhid,
  name: patients.name,
  sex: patients.sex,
  dob: patients.dob,
  phone: patients.phone,
};
export type PatientSummary = Pick<
  typeof patients.$inferSelect,
  keyof typeof patientSummary
>;

/** The header of a printed bill or receipt. */
export type Seller = {
  name: string;
  address: string;
  phone: string;
  gstin: string | null;
  registrationNo: string | null;
  /** On pharmacy bills only. */
  drugLicenceNo: string | null;
  footer: string;
};

/** The mode a payment had before the owner corrected it; null when nobody did. */
export const correctedFrom = sql<PaymentMode | null>`(
  select ${auditLog.detail} ->> 'fromMode' from ${auditLog}
  where ${auditLog.action} = 'payment.correct_mode' and ${auditLog.entityId} = ${payments.id}
  order by ${auditLog.id} desc limit 1)`;

/** Everything a bill page or print shows. */
export type BillView = {
  /** `balancePaise` below zero is money to give back. */
  bill: Bill & { balancePaise: number };
  items: (typeof billItems.$inferSelect)[];
  payments: (typeof payments.$inferSelect & {
    receivedByName: string;
    correctedFrom: PaymentMode | null;
  })[];
  patient: PatientSummary;
  doctor: Pick<
    typeof doctors.$inferSelect,
    'id' | 'name' | 'speciality' | 'qualification' | 'registrationNo'
  > | null;
  /** The OPD token, when the bill is for a booked visit. */
  tokenNo: number | null;
  /** On the bill of a new visit: what the next one costs, and until which day. */
  followUp: { feePaise: number; lastDay: string } | null;
  /** The admission number, on a final or on-account bill. */
  ipNo: string | null;
  seller: Seller;
  createdByName: string;
};

export async function getBill(db: Db, actor: Actor, billId: number): Promise<BillView> {
  const [bill] = await db
    .select({ type: bills.type })
    .from(bills)
    .where(eq(bills.id, billId));
  if (!bill) throw new NotFoundError('Bill not found.');
  assertCan(actor, `bill.read.${bill.type}`);
  return loadBill(db, billId);
}

/** Without a permission check: for `getBill` and shared links only. */
export async function loadBill(db: Db, billId: number): Promise<BillView> {
  const [row] = await db
    .select({
      bill: bills,
      patient: patientSummary,
      doctor: {
        id: doctors.id,
        name: doctors.name,
        speciality: doctors.speciality,
        qualification: doctors.qualification,
        registrationNo: doctors.registrationNo,
      },
      tokenNo: appointments.tokenNo,
      followUpFeePaise: doctors.followUpFeePaise,
      // The same day as in `followUpWindows`, which decides what the next visit is.
      followUpLastDay: sql<string | null>`case
        when ${appointments.visitType} = 'new' and ${doctors.followUpDays} > 0
        then (${appointments.date} + ${doctors.followUpDays})::text end`,
      ipNo: admissions.ipNo,
      createdByName: users.fullName,
    })
    .from(bills)
    .innerJoin(patients, eq(patients.id, bills.patientId))
    .innerJoin(users, eq(users.id, bills.createdBy))
    .leftJoin(doctors, eq(doctors.id, bills.doctorId))
    .leftJoin(appointments, eq(appointments.id, bills.appointmentId))
    .leftJoin(admissions, eq(admissions.id, bills.admissionId))
    .where(eq(bills.id, billId));
  const items = await db
    .select()
    .from(billItems)
    .where(eq(billItems.billId, billId))
    .orderBy(asc(billItems.lineNo));
  const paymentRows = await db
    .select({ payment: payments, receivedByName: users.fullName, correctedFrom })
    .from(payments)
    .innerJoin(users, eq(users.id, payments.receivedBy))
    .where(eq(payments.billId, billId))
    .orderBy(asc(payments.id));
  const { bill, followUpFeePaise, followUpLastDay, ...rest } = row!;
  return {
    ...rest,
    bill: { ...bill, balancePaise: balanceOf(bill) },
    followUp: followUpLastDay
      ? { feePaise: followUpFeePaise!, lastDay: followUpLastDay }
      : null,
    items,
    payments: paymentRows.map(({ payment, ...more }) => ({ ...payment, ...more })),
    seller: await loadSeller(db, bill),
  };
}

/** Nothing is owed on a cancelled bill, or on one that the final bill will settle. */
function balanceOf(
  bill: Pick<Bill, 'status' | 'onIpdAccount' | 'totalPaise' | 'paidPaise'>
): number {
  return bill.status === 'cancelled' || bill.onIpdAccount
    ? 0
    : bill.totalPaise - bill.paidPaise;
}

/** The GST number is the one on the bill; a deposit (no bill) shows today's. */
export async function loadSeller(
  db: Db,
  bill: Pick<Bill, 'type' | 'sellerGstin'> | null
): Promise<Seller> {
  const [settings] = await db.select().from(clinicSettings);
  const { address, phone, registrationNo, receiptFooter: footer } = settings!;
  const isPharmacy = bill?.type === 'pharmacy';
  return {
    name: isPharmacy ? settings!.pharmacyName : settings!.clinicName,
    address,
    phone,
    gstin: bill ? bill.sellerGstin : settings!.clinicGstin,
    registrationNo,
    drugLicenceNo: isPharmacy ? settings!.drugLicenceNo : null,
    footer,
  };
}

const billRow = {
  id: bills.id,
  billNo: bills.billNo,
  type: bills.type,
  status: bills.status,
  onIpdAccount: bills.onIpdAccount,
  settledInBillId: bills.settledInBillId,
  labStatus: bills.labStatus,
  totalPaise: bills.totalPaise,
  paidPaise: bills.paidPaise,
  createdAt: bills.createdAt,
  patientId: patients.id,
  patientName: patients.name,
  uhid: patients.uhid,
};
export type BillRow = Pick<
  Bill,
  Exclude<keyof typeof billRow, 'patientName' | 'uhid'>
> & { patientName: string; uhid: string; balancePaise: number };

/** Newest first, only of the types this person may read. Dates are days in India. */
export async function listBills(
  db: Db,
  actor: Actor,
  input: {
    patientId?: number;
    type?: BillType;
    fromDate?: string;
    toDate?: string;
    limit: number;
  }
): Promise<BillRow[]> {
  const { patientId, type, fromDate, toDate, limit } = input;
  if (type) assertCan(actor, `bill.read.${type}`);
  const types = type
    ? [type]
    : billType.enumValues.filter((t) => can(actor, `bill.read.${t}`));
  const rows = await db
    .select(billRow)
    .from(bills)
    .innerJoin(patients, eq(patients.id, bills.patientId))
    .where(
      and(
        inArray(bills.type, types),
        patientId === undefined ? undefined : eq(bills.patientId, patientId),
        fromDate ? gte(bills.createdAt, istDayRange(fromDate).start) : undefined,
        toDate ? lt(bills.createdAt, istDayRange(toDate).end) : undefined
      )
    )
    .orderBy(desc(bills.createdAt), desc(bills.id))
    .limit(limit);
  return rows.map((row) => ({ ...row, balancePaise: balanceOf(row) }));
}
