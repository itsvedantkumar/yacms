import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  sql,
} from 'drizzle-orm';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  admissions,
  appointments,
  bills,
  billType,
  doctorLeaves,
  doctors,
  doctorSittings,
  patients,
} from '@/db/schema';
import { istDate, istDayRange } from '@/domain/dates';
import type { Patient } from './patients';

/*
 * What a patient did here and still owes. The bills themselves come from `listBills`.
 */

const RECENT_LIMIT = 20;

/** Bills that can be paid now: not cancelled, not waiting for an IPD final bill. */
const isOpen = and(eq(bills.status, 'issued'), eq(bills.onIpdAccount, false));
const balancePaise = sql<number>`${bills.totalPaise} - ${bills.paidPaise}`.mapWith(
  Number
);

/** The last 20 registered, newest first. */
export async function recentPatients(db: Db, actor: Actor): Promise<Patient[]> {
  assertCan(actor, 'patient.read');
  return db.select().from(patients).orderBy(desc(patients.id)).limit(RECENT_LIMIT);
}

const isDue = and(isOpen, gt(bills.totalPaise, bills.paidPaise));

/** How many bills have money still to come, and how much that is. */
export async function duesTotal(
  db: Db,
  actor: Actor
): Promise<{ count: number; paise: number }> {
  assertCan(actor, 'dues.read');
  const [row] = await db
    .select({
      count: count(),
      paise: sql<number>`coalesce(sum(${balancePaise}), 0)`.mapWith(Number),
    })
    .from(bills)
    .where(isDue);
  return row!;
}

/**
 * The bills with money still to come, oldest first: all, or the first `limit`, and only
 * those made on an earlier day than `before`.
 */
export async function dues(
  db: Db,
  actor: Actor,
  { limit, before }: { limit?: number; before?: string } = {}
) {
  assertCan(actor, 'dues.read');
  const rows = db
    .select({
      id: bills.id,
      billNo: bills.billNo,
      type: bills.type,
      createdAt: bills.createdAt,
      totalPaise: bills.totalPaise,
      paidPaise: bills.paidPaise,
      balancePaise,
      patientId: patients.id,
      patientName: patients.name,
      uhid: patients.uhid,
      phone: patients.phone,
    })
    .from(bills)
    .innerJoin(patients, eq(patients.id, bills.patientId))
    .where(
      and(isDue, before ? lt(bills.createdAt, istDayRange(before).start) : undefined)
    )
    .orderBy(asc(bills.createdAt), asc(bills.id));
  return limit === undefined ? rows : rows.limit(limit);
}
export type DueRow = Awaited<ReturnType<typeof dues>>[number];

/**
 * What the patient owes on the bills this person may read. Below zero is money to give
 * back. The running charges of a current admission are not in it.
 */
export async function patientBalance(
  db: Db,
  actor: Actor,
  patientId: number
): Promise<number> {
  assertCan(actor, 'patient.read');
  const types = billType.enumValues.filter((type) => can(actor, `bill.read.${type}`));
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${balancePaise}), 0)`.mapWith(Number) })
    .from(bills)
    .where(and(isOpen, eq(bills.patientId, patientId), inArray(bills.type, types)));
  return row!.total;
}

const feePaise = sql<number>`case when ${appointments.visitType} = 'new'
  then ${doctors.newFeePaise} else ${doctors.followUpFeePaise} end`.mapWith(Number);

/**
 * What these patients can be asked for now: the bills with money still to come that this
 * person may read, and the fees of today's visits, unless the doctor is away. Nobody else
 * is in the map, and nobody at all for someone who may not see what is pending.
 */
export async function owedByPatient(
  db: Db,
  actor: Actor,
  patientIds: number[]
): Promise<Map<number, number>> {
  if (patientIds.length === 0 || !can(actor, 'dues.read')) return new Map();
  const types = billType.enumValues.filter((type) => can(actor, `bill.read.${type}`));
  const onBills = await db
    .select({ patientId: bills.patientId, paise: balancePaise })
    .from(bills)
    .where(and(isDue, inArray(bills.patientId, patientIds), inArray(bills.type, types)));
  const forVisits = can(actor, 'appointment.manage')
    ? await db
        .select({ patientId: appointments.patientId, paise: feePaise })
        .from(appointments)
        .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
        .leftJoin(
          doctorLeaves,
          and(
            eq(doctorLeaves.doctorId, appointments.doctorId),
            eq(doctorLeaves.date, appointments.date)
          )
        )
        .where(
          and(
            isNull(doctorLeaves.id),
            inArray(appointments.patientId, patientIds),
            eq(appointments.date, istDate()),
            eq(appointments.status, 'booked'),
            isNull(appointments.billId)
          )
        )
    : [];
  const owed = new Map<number, number>();
  for (const { patientId, paise } of [...onBills, ...forVisits]) {
    if (paise > 0) owed.set(patientId, (owed.get(patientId) ?? 0) + paise);
  }
  return owed;
}

/** OPD visits, booked and cancelled, latest day first. */
export async function patientVisits(
  db: Db,
  actor: Actor,
  { patientId, limit }: { patientId: number; limit: number }
) {
  assertCan(actor, 'appointment.manage');
  const rows = await db
    .select({
      id: appointments.id,
      date: appointments.date,
      startTime: doctorSittings.startTime,
      tokenNo: appointments.tokenNo,
      visitType: appointments.visitType,
      status: appointments.status,
      doctorId: doctors.id,
      doctorName: doctors.name,
      /** The doctor is away on that day. */
      isAway: sql<boolean>`${doctorLeaves.id} is not null`,
      newFeePaise: doctors.newFeePaise,
      followUpFeePaise: doctors.followUpFeePaise,
      billId: appointments.billId,
      billNo: bills.billNo,
    })
    .from(appointments)
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(doctorSittings, eq(doctorSittings.id, appointments.sittingId))
    .leftJoin(
      doctorLeaves,
      and(
        eq(doctorLeaves.doctorId, appointments.doctorId),
        eq(doctorLeaves.date, appointments.date)
      )
    )
    .leftJoin(bills, eq(bills.id, appointments.billId))
    .where(eq(appointments.patientId, patientId))
    .orderBy(desc(appointments.date), desc(appointments.id))
    .limit(limit);
  return rows.map(({ newFeePaise, followUpFeePaise, ...visit }) => ({
    ...visit,
    /** What the consultation costs now, for a visit without a bill. */
    feePaise: visit.visitType === 'new' ? newFeePaise : followUpFeePaise,
  }));
}
export type VisitRow = Awaited<ReturnType<typeof patientVisits>>[number];

export type VisitsAround = {
  /** From today on, the next one first. */
  upcoming: {
    id: number;
    date: string;
    startTime: string;
    doctorName: string;
    /** The doctor is away on that day. */
    isAway: boolean;
    billId: number | null;
  }[];
  /** The latest before today. */
  last: { date: string; doctorName: string } | null;
};

/** The booked visits to come of each of these patients, and the last one before today. */
export async function visitsAround(
  db: Db,
  actor: Actor,
  patientIds: number[]
): Promise<Map<number, VisitsAround>> {
  assertCan(actor, 'appointment.manage');
  const today = istDate();
  const { patientId, date } = appointments;
  const isTheirs = and(inArray(patientId, patientIds), eq(appointments.status, 'booked'));
  const upcoming = await db
    .select({
      patientId,
      visit: {
        ...{ id: appointments.id, date, startTime: doctorSittings.startTime },
        ...{ doctorName: doctors.name, billId: appointments.billId },
        isAway: sql<boolean>`${doctorLeaves.id} is not null`,
      },
    })
    .from(appointments)
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(doctorSittings, eq(doctorSittings.id, appointments.sittingId))
    .leftJoin(
      doctorLeaves,
      and(eq(doctorLeaves.doctorId, appointments.doctorId), eq(doctorLeaves.date, date))
    )
    .where(and(isTheirs, gte(date, today)))
    .orderBy(asc(date), asc(doctorSittings.startTime), asc(appointments.id));
  const last = await db
    .selectDistinctOn([patientId], {
      patientId,
      visit: { date, doctorName: doctors.name },
    })
    .from(appointments)
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(doctorSittings, eq(doctorSittings.id, appointments.sittingId))
    .where(and(isTheirs, lt(date, today)))
    .orderBy(
      asc(patientId),
      desc(date),
      desc(doctorSittings.startTime),
      desc(appointments.id)
    );
  const around = new Map<number, VisitsAround>(
    patientIds.map((id) => [id, { upcoming: [], last: null }])
  );
  for (const { patientId, visit } of upcoming)
    around.get(patientId)!.upcoming.push(visit);
  for (const { patientId, visit } of last) around.get(patientId)!.last = visit;
  return around;
}

/** Every IPD stay, latest first; a current one is always the first. */
export async function patientAdmissions(db: Db, actor: Actor, patientId: number) {
  assertCan(actor, 'admission.list');
  return db
    .select({
      id: admissions.id,
      ipNo: admissions.ipNo,
      status: admissions.status,
      room: admissions.room,
      admittedAt: admissions.admittedAt,
      dischargedAt: admissions.dischargedAt,
      doctorName: doctors.name,
      finalBillId: admissions.finalBillId,
      finalBillNo: bills.billNo,
    })
    .from(admissions)
    .innerJoin(doctors, eq(doctors.id, admissions.doctorId))
    .leftJoin(bills, eq(bills.id, admissions.finalBillId))
    .where(eq(admissions.patientId, patientId))
    .orderBy(asc(admissions.status), desc(admissions.admittedAt), desc(admissions.id));
}
export type AdmissionRow = Awaited<ReturnType<typeof patientAdmissions>>[number];
