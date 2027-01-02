import { and, desc, eq, or, sql } from 'drizzle-orm';
import { alias, type PgColumn } from 'drizzle-orm/pg-core';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  admissionCharges,
  admissions,
  appointments,
  assistantLinks,
  auditLog,
  bills,
  doctors,
  doctorSittings,
  medicineBatches,
  medicines,
  patients,
  payments,
  payoutHeads,
  services,
  stockMovements,
  users,
} from '@/db/schema';

/** What the services put into `detail`; which of it depends on the action. */
type Detail = {
  amountPaise?: number;
  totalPaise?: number;
  refundPaise?: number;
  pricePaise?: number;
  qtyDelta?: number;
  mode?: string;
  /** Before a correction. */
  fromMode?: string;
  role?: string;
  /** Of a moved visit. */
  fromDate?: string;
  toDate?: string;
  billNo?: string;
  followUpDays?: number;
  /** The names of the changed columns. */
  fields?: string[];
  /** Before and after a change of a medicine or a batch; only what was changed. */
  from?: MedicineRules & { mfgDate?: string | null };
  to?: MedicineRules & { mfgDate?: string | null };
  /** Of a delivery. */
  batchNo?: string;
  units?: number;
  packSize?: number;
  packMrpPaise?: number;
  /** Of a new bill. */
  discountPaise?: number;
  paidPaise?: number;
  /** Of items added to a bill. */
  addedPaise?: number;
  /** Of a payment that is a deposit. */
  admissionId?: number | null;
  /** How many charges were added again, or rows a payout split has. */
  count?: number;
  /** Of a payout split: its rows, and the sum and the rows before a change. */
  rows?: PayoutRow[];
  fromPaise?: number;
  fromRows?: PayoutRow[];
  /** Of a discharge summary. */
  version?: number;
  /** Of a login: the doctor it signs for. */
  doctorId?: number | null;
  /** Of photos: what they show, how many, and the delivery of a supplier's bill. */
  kind?: string;
  photos?: number;
  deliveryId?: string | null;
  /** Whether the staff may make bills from then on. */
  staffBilling?: boolean;
} & MedicineRules;
type PayoutRow = { headId: number; doctorId: number | null; amountPaise: number };
type MedicineRules = { scheduleH1?: boolean; gstRateBp?: number; isActive?: boolean };

/** The log outlives its records: what was read from one that is gone is null. */
export type AuditEntry = {
  id: number;
  at: Date;
  /** Null when nobody was signed in, as for a failed login. */
  byName: string | null;
  /** The name of the assistant link it was done through, if any. */
  viaLink: string | null;
  action: string;
  detail: Detail;
  /** Null for no record at all, as when nobody has the username of a failed login. */
  entityId: number | null;
  /** The record it is about, when that has a page of its own. */
  billId: number | null;
  paymentId: number | null;
  admissionId: number | null;
  /** For a visit too. */
  patientId: number | null;
  /** For stock too. */
  medicineId: number | null;
  /** For an admission, or a charge on it. */
  ipNo: string | null;
  /** For stock: what is counted, such as tablets. */
  unit: string | null;
  /** For stock. */
  batchNo: string | null;
  /** For a login: the doctor it was made to sign for. */
  signsFor: string | null;
  /** The name or number of the record. */
  subject: string | null;
  /** What was written at the time. */
  reason: string | null;
};

const PAGE_SIZE = 50;

/** Who did what, newest first. The log itself holds ids; this adds the names. */
export async function auditTrail(
  db: Db,
  actor: Actor,
  { page }: { page: number }
): Promise<{ entries: AuditEntry[]; hasMore: boolean }> {
  assertCan(actor, 'audit.read');
  const staff = alias(users, 'staff');
  const signer = alias(doctors, 'signer');
  const via = alias(assistantLinks, 'via');
  const aboutLink = alias(assistantLinks, 'about_link');
  const linkPerson = alias(users, 'link_person');
  const isAbout = (entity: string, id: PgColumn) =>
    and(eq(auditLog.entity, entity), eq(id, auditLog.entityId));

  const rows = await db
    .select({
      id: auditLog.id,
      at: auditLog.at,
      byName: users.fullName,
      viaLink: via.label,
      action: auditLog.action,
      detail: sql<Detail>`${auditLog.detail}`,
      entityId: auditLog.entityId,
      billId: bills.id,
      paymentId: payments.id,
      admissionId: admissions.id,
      patientId: patients.id,
      medicineId: medicines.id,
      ipNo: admissions.ipNo,
      unit: medicines.unit,
      batchNo: medicineBatches.batchNo,
      signsFor: signer.name,
      subject: sql<string | null>`coalesce(${bills.billNo}, ${payments.receiptNo},
        ${admissionCharges.description}, ${patients.uhid}, ${staff.fullName},
        ${doctors.name}, ${services.name}, ${medicines.name}, ${payoutHeads.name},
        ${aboutLink.label} || ' for ' || ${linkPerson.fullName})`,
      reason: sql<string | null>`coalesce(${auditLog.detail} ->> 'reason',
        ${bills.cancelReason}, ${payments.reason},
        ${admissionCharges.removeReason}, ${appointments.cancelReason},
        ${stockMovements.reason})`,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.userId))
    .leftJoin(via, eq(via.id, auditLog.assistantLinkId))
    .leftJoin(staff, isAbout('user', staff.id))
    .leftJoin(
      signer,
      and(
        eq(auditLog.entity, 'user'),
        sql`${signer.id} = (${auditLog.detail} ->> 'doctorId')::int`
      )
    )
    .leftJoin(bills, isAbout('bill', bills.id))
    .leftJoin(payments, isAbout('payment', payments.id))
    .leftJoin(admissionCharges, isAbout('admission_charge', admissionCharges.id))
    .leftJoin(
      admissions,
      or(
        isAbout('admission', admissions.id),
        eq(admissions.id, admissionCharges.admissionId)
      )
    )
    .leftJoin(appointments, isAbout('appointment', appointments.id))
    .leftJoin(
      patients,
      or(isAbout('patient', patients.id), eq(patients.id, appointments.patientId))
    )
    .leftJoin(doctorSittings, isAbout('sitting', doctorSittings.id))
    .leftJoin(
      doctors,
      or(isAbout('doctor', doctors.id), eq(doctors.id, doctorSittings.doctorId))
    )
    .leftJoin(services, isAbout('service', services.id))
    .leftJoin(payoutHeads, isAbout('payout_head', payoutHeads.id))
    .leftJoin(medicineBatches, isAbout('batch', medicineBatches.id))
    .leftJoin(
      medicines,
      or(isAbout('medicine', medicines.id), eq(medicines.id, medicineBatches.medicineId))
    )
    .leftJoin(
      stockMovements,
      and(
        eq(stockMovements.batchId, medicineBatches.id),
        sql`${stockMovements.id} = (${auditLog.detail} ->> 'movementId')::int`
      )
    )
    .leftJoin(aboutLink, isAbout('assistant_link', aboutLink.id))
    .leftJoin(linkPerson, eq(linkPerson.id, aboutLink.userId))
    .orderBy(desc(auditLog.id))
    // One more than fits, to know whether there is a next page.
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return { entries: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}
