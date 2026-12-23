import { and, asc, eq, gt, gte, inArray, lt, max, ne, sql } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { appointments, doctors, doctorSittings } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from './audit';

export type Doctor = typeof doctors.$inferSelect;
export type DoctorDetails = Omit<Doctor, 'id' | 'isActive' | 'sortOrder'>;
export type Sitting = typeof doctorSittings.$inferSelect;
/** Times are `HH:MM`. */
type SittingHours = Pick<Sitting, 'startTime' | 'endTime' | 'maxPatients'>;

const deskColumns = {
  id: doctors.id,
  name: doctors.name,
  speciality: doctors.speciality,
  qualification: doctors.qualification,
  registrationNo: doctors.registrationNo,
  newFeePaise: doctors.newFeePaise,
  followUpFeePaise: doctors.followUpFeePaise,
  followUpDays: doctors.followUpDays,
  isActive: doctors.isActive,
};

/** For the forms of every desk, so without the doctor's share. */
export async function listDoctors(
  db: Db,
  actor: Actor,
  { activeOnly = false }: { activeOnly?: boolean } = {}
) {
  assertCan(actor, 'patient.read'); // any desk
  return db
    .select(deskColumns)
    .from(doctors)
    .where(activeOnly ? eq(doctors.isActive, true) : undefined)
    .orderBy(asc(doctors.sortOrder), asc(doctors.name));
}

/** For Settings: everything about every doctor. */
export async function listDoctorsWithSittings(db: Db, actor: Actor) {
  assertCan(actor, 'settings.manage');
  const rows = await db
    .select()
    .from(doctors)
    .orderBy(asc(doctors.sortOrder), asc(doctors.name));
  const sittings = await activeSittings(db);
  return rows.map((doctor) => ({
    ...doctor,
    sittings: sittings.filter(({ doctorId }) => doctorId === doctor.id),
  }));
}

/** One doctor, and for each sitting the number of visits booked from today on. */
export async function getDoctor(db: Db, actor: Actor, doctorId: number) {
  assertCan(actor, 'settings.manage');
  const [doctor] = await db.select().from(doctors).where(eq(doctors.id, doctorId));
  if (!doctor) throw new NotFoundError('Doctor not found.');
  const sittings = await activeSittings(db, doctorId);
  const booked = await db
    .select({ sittingId: appointments.sittingId, visits: sql<number>`count(*)::int` })
    .from(appointments)
    .where(
      and(
        eq(appointments.doctorId, doctorId),
        eq(appointments.status, 'booked'),
        gte(appointments.date, istDate())
      )
    )
    .groupBy(appointments.sittingId);
  const visitsOf = new Map(booked.map(({ sittingId, visits }) => [sittingId, visits]));
  return {
    ...doctor,
    sittings: sittings.map((sitting) => ({
      ...sitting,
      upcomingVisits: visitsOf.get(sitting.id) ?? 0,
    })),
  };
}

/** Monday first. */
function activeSittings(db: Db, doctorId?: number): Promise<Sitting[]> {
  return db
    .select()
    .from(doctorSittings)
    .where(
      and(
        eq(doctorSittings.isActive, true),
        doctorId === undefined ? undefined : eq(doctorSittings.doctorId, doctorId)
      )
    )
    .orderBy(sql`(${doctorSittings.weekday} + 6) % 7`, asc(doctorSittings.startTime));
}

export async function createDoctor(
  db: Db,
  actor: Actor,
  details: DoctorDetails
): Promise<number> {
  assertCan(actor, 'settings.manage');
  return db.transaction(async (tx) => {
    const [last] = await tx.select({ order: max(doctors.sortOrder) }).from(doctors);
    const [row] = await tx
      .insert(doctors)
      .values({ ...details, sortOrder: (last!.order ?? 0) + 1 })
      .returning({ id: doctors.id });
    await logAudit(tx, actor, 'doctor.create', 'doctor', row!.id, feesOf(details));
    return row!.id;
  });
}

/** Bills already made keep their fee and share. */
export async function updateDoctor(
  db: Db,
  actor: Actor,
  { doctorId, ...details }: DoctorDetails & { doctorId: number }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  await db.transaction(async (tx) => {
    await lockDoctor(tx, doctorId);
    await tx.update(doctors).set(details).where(eq(doctors.id, doctorId));
    await logAudit(tx, actor, 'doctor.update', 'doctor', doctorId, feesOf(details));
  });
}

function feesOf(details: DoctorDetails) {
  const { newFeePaise, followUpFeePaise, followUpDays, shareBp } = details;
  return { newFeePaise, followUpFeePaise, followUpDays, shareBp };
}

/** An inactive doctor cannot be booked. Visits already booked stay. */
export async function setDoctorActive(
  db: Db,
  actor: Actor,
  { doctorId, isActive }: { doctorId: number; isActive: boolean }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  await db.transaction(async (tx) => {
    await lockDoctor(tx, doctorId);
    await tx.update(doctors).set({ isActive }).where(eq(doctors.id, doctorId));
    const action = isActive ? 'doctor.activate' : 'doctor.deactivate';
    await logAudit(tx, actor, action, 'doctor', doctorId);
  });
}

/** The same hours on each of these weekdays (0 is Sunday): all of them or none. */
export async function addSittings(
  db: Db,
  actor: Actor,
  {
    doctorId,
    weekdays,
    ...hours
  }: SittingHours & { doctorId: number; weekdays: number[] }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  assertEndsAfterStart(hours);
  await db.transaction(async (tx) => {
    await lockDoctor(tx, doctorId);
    await assertNoOverlap(tx, doctorId, weekdays, hours);
    const rows = await tx
      .insert(doctorSittings)
      .values(weekdays.map((weekday) => ({ ...hours, doctorId, weekday })))
      .returning({ id: doctorSittings.id, weekday: doctorSittings.weekday });
    for (const { id, weekday } of rows) {
      await logAudit(tx, actor, 'sitting.add', 'sitting', id, {
        doctorId,
        weekday,
        ...hours,
      });
    }
  });
}

/**
 * Changes the sitting in place, so visits already booked keep their place and token.
 * The weekday cannot change, because those visits have a date.
 */
export async function updateSitting(
  db: Db,
  actor: Actor,
  { sittingId, ...hours }: SittingHours & { sittingId: number }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  assertEndsAfterStart(hours);
  await db.transaction(async (tx) => {
    const { doctorId, weekday } = await findSitting(tx, sittingId);
    await lockDoctor(tx, doctorId);
    await assertNoOverlap(tx, doctorId, [weekday], hours, sittingId);
    await tx.update(doctorSittings).set(hours).where(eq(doctorSittings.id, sittingId));
    await logAudit(tx, actor, 'sitting.update', 'sitting', sittingId, hours);
  });
}

/** Stops new bookings. Visits already booked stay. */
export async function removeSitting(
  db: Db,
  actor: Actor,
  { sittingId }: { sittingId: number }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  await db.transaction(async (tx) => {
    await findSitting(tx, sittingId);
    await tx
      .update(doctorSittings)
      .set({ isActive: false })
      .where(eq(doctorSittings.id, sittingId));
    await logAudit(tx, actor, 'sitting.remove', 'sitting', sittingId);
  });
}

/** Changes to one doctor's sittings wait for each other here. */
async function lockDoctor(tx: Db, doctorId: number): Promise<void> {
  const [row] = await tx
    .select({ id: doctors.id })
    .from(doctors)
    .where(eq(doctors.id, doctorId))
    .for('no key update');
  if (!row) throw new NotFoundError('Doctor not found.');
}

async function findSitting(tx: Db, sittingId: number): Promise<Sitting> {
  const [row] = await tx
    .select()
    .from(doctorSittings)
    .where(and(eq(doctorSittings.id, sittingId), eq(doctorSittings.isActive, true)));
  if (!row) throw new NotFoundError('This sitting was already removed.');
  return row;
}

function assertEndsAfterStart({ startTime, endTime }: SittingHours): void {
  if (endTime <= startTime) {
    throw new ValidationError('The end must be later than the start.', 'endTime');
  }
}

async function assertNoOverlap(
  tx: Db,
  doctorId: number,
  weekdays: number[],
  { startTime, endTime }: SittingHours,
  exceptId?: number
): Promise<void> {
  const [clash] = await tx
    .select({ weekday: doctorSittings.weekday })
    .from(doctorSittings)
    .where(
      and(
        eq(doctorSittings.doctorId, doctorId),
        eq(doctorSittings.isActive, true),
        inArray(doctorSittings.weekday, weekdays),
        lt(doctorSittings.startTime, endTime),
        gt(doctorSittings.endTime, startTime),
        exceptId === undefined ? undefined : ne(doctorSittings.id, exceptId)
      )
    )
    .limit(1);
  if (clash) {
    throw new ValidationError(
      `This overlaps the ${weekdayName(clash.weekday)} sitting that is already there.`,
      'startTime'
    );
  }
}

const weekdayFormat = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long',
  timeZone: 'UTC',
});
/** 4 January 1970 was a Sunday. */
const weekdayName = (weekday: number) =>
  weekdayFormat.format(Date.UTC(1970, 0, 4 + weekday));
