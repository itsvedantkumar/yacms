import { and, asc, between, eq, gte, max, type SQL, sql } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import { formatDay, formatTime } from '@/components/format';
import type { Db } from '@/db/client';
import {
  appointments,
  bills,
  clinicSettings,
  doctorLeaves,
  doctors,
  doctorSittings,
  patients,
} from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { fillMessage, whatsAppUrl } from '@/domain/messages';
import { logAudit } from './audit';
import {
  createBill,
  type CreateBillInput,
  type CreatedBill,
  type LineInput,
  lockPatient,
} from './bills';
import { getMessageSettings } from './settings';

type AppointmentRow = typeof appointments.$inferSelect;
type VisitType = AppointmentRow['visitType'];

export const DAYS_AHEAD = 30;

export type OpenSitting = {
  id: number;
  date: string;
  startTime: string;
  endTime: string;
  maxPatients: number;
  booked: number;
  nextToken: number;
  /** Today's sitting whose hours have passed. It can still be booked. */
  isOver: boolean;
  /** Why it cannot be booked; `booked` when this patient is in it already. */
  closed: 'full' | 'away' | 'booked' | null;
};
export type BookableDoctor = {
  id: number;
  name: string;
  speciality: string;
  newFeePaise: number;
  followUpFeePaise: number;
  /** By date and time. */
  sittings: OpenSitting[];
};

/** Every doctor with the sittings from today to 30 days ahead, also the closed ones. */
export async function openSittings(
  db: Db,
  actor: Actor
): Promise<{ today: string; asOf: Date; doctors: BookableDoctor[] }> {
  assertCan(actor, 'appointment.manage');
  const asOf = new Date();
  const today = istDate(asOf);
  const lastDay = addDays(today, DAYS_AHEAD);

  const doctorRows = await db
    .select()
    .from(doctors)
    .where(eq(doctors.isActive, true))
    .orderBy(asc(doctors.sortOrder), asc(doctors.name));
  const sittingRows = await db
    .select()
    .from(doctorSittings)
    .where(eq(doctorSittings.isActive, true))
    .orderBy(asc(doctorSittings.startTime));
  const leaves = await db
    .select()
    .from(doctorLeaves)
    .where(between(doctorLeaves.date, today, lastDay));
  const counts = await db
    .select({
      sittingId: appointments.sittingId,
      date: appointments.date,
      ...placesTaken,
    })
    .from(appointments)
    .where(between(appointments.date, today, lastDay))
    .groupBy(appointments.sittingId, appointments.date);

  const away = new Set(leaves.map((leave) => `${leave.doctorId} ${leave.date}`));
  const countOf = new Map(counts.map((row) => [`${row.sittingId} ${row.date}`, row]));
  const days = Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDays(today, i));

  const sittingsOf = (doctorId: number) => {
    const own = sittingRows.filter((sitting) => sitting.doctorId === doctorId);
    return days.flatMap((date) =>
      own
        .filter((sitting) => sitting.weekday === weekdayOf(date))
        .map(({ id, startTime, endTime, maxPatients }): OpenSitting => {
          const { booked = 0, lastToken = null } = countOf.get(`${id} ${date}`) ?? {};
          const isFull = booked >= maxPatients;
          return {
            id,
            date,
            startTime,
            endTime,
            maxPatients,
            booked,
            nextToken: (lastToken ?? 0) + 1,
            isOver: new Date(`${date}T${endTime}+05:30`) <= asOf,
            closed: away.has(`${doctorId} ${date}`) ? 'away' : isFull ? 'full' : null,
          };
        })
    );
  };
  return {
    today,
    asOf,
    doctors: doctorRows.map(
      ({ id, name, speciality, newFeePaise, followUpFeePaise }) => ({
        id,
        name,
        speciality,
        newFeePaise,
        followUpFeePaise,
        sittings: sittingsOf(id),
      })
    ),
  };
}

const placesTaken = {
  booked: sql`count(*) filter (where ${appointments.status} = 'booked')`.mapWith(Number),
  /** Of the cancelled ones too: their tokens are not given again. */
  lastToken: max(appointments.tokenNo),
};

export type FollowUpWindow = { doctorId: number; firstDay: string; lastDay: string };

/**
 * The days on which a visit counts as a follow-up of an earlier new visit, per doctor.
 * On any other day the visit is a new one.
 */
export async function followUpWindows(
  db: Db,
  actor: Actor,
  { patientId }: { patientId: number }
): Promise<FollowUpWindow[]> {
  assertCan(actor, 'appointment.manage');
  const lastDay = sql<string>`(${appointments.date} + ${doctors.followUpDays})::text`;
  return db
    .select({ doctorId: appointments.doctorId, firstDay: appointments.date, lastDay })
    .from(appointments)
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .where(
      and(
        eq(appointments.patientId, patientId),
        eq(appointments.status, 'booked'),
        eq(appointments.visitType, 'new'),
        gte(lastDay, istDate())
      )
    )
    .orderBy(asc(appointments.date));
}

export type Booking = {
  patientId: number;
  sittingId: number;
  date: string;
  visitType: VisitType;
  /** When the form was opened: a booking made by it since then is its own. */
  openedAt: Date;
};
export type Booked = { appointmentId: number; tokenNo: number };

/** Gives the next token of a sitting. The same form sent again gets the same token. */
export async function bookAppointment(
  db: Db,
  actor: Actor,
  input: Booking
): Promise<Booked> {
  assertCan(actor, 'appointment.manage');
  const { patientId, sittingId, date, visitType } = input;
  return db.transaction(async (tx) => {
    const sitting = await lockSitting(tx, sittingId);
    const patient = await lockPatient(tx, patientId);
    const earlier = await findBooked(tx, input);
    if (earlier) {
      const isSameForm =
        earlier.createdBy === actor.id &&
        earlier.createdAt >= input.openedAt &&
        earlier.visitType === visitType;
      if (isSameForm) return { appointmentId: earlier.id, tokenNo: earlier.tokenNo };
      throw alreadyBooked(patient.name, earlier.tokenNo);
    }
    const booked = await giveToken(tx, actor, sitting, { patientId, date, visitType });
    if (visitType === 'follow_up') {
      const { doctorId } = sitting;
      await logOverride(tx, actor, { ...booked, patientId, doctorId, date });
    }
    return booked;
  });
}

/**
 * Staff may choose "Follow-up", which often costs nothing, for any visit. The log tells
 * the owner when no new visit allows it.
 */
async function logOverride(
  tx: Db,
  actor: Actor,
  visit: { appointmentId: number; patientId: number; doctorId: number; date: string }
): Promise<void> {
  const { appointmentId, patientId, doctorId, date } = visit;
  const windows = await followUpWindows(tx, actor, { patientId });
  const isAllowed = windows.some(
    (window) =>
      window.doctorId === doctorId && window.firstDay <= date && date <= window.lastDay
  );
  if (isAllowed) return;
  const [doctor] = await tx
    .select({ followUpDays: doctors.followUpDays })
    .from(doctors)
    .where(eq(doctors.id, doctorId));
  const action = 'appointment.follow_up_override';
  await logAudit(tx, actor, action, 'appointment', appointmentId, doctor);
}

type Sitting = typeof doctorSittings.$inferSelect;

/** Holds the places and tokens of a sitting until the transaction ends. */
async function lockSitting(tx: Db, sittingId: number): Promise<Sitting> {
  const [sitting] = await tx
    .select()
    .from(doctorSittings)
    .where(eq(doctorSittings.id, sittingId))
    .for('no key update');
  if (!sitting) throw new NotFoundError('Sitting not found.');
  return sitting;
}

/** This patient's booking in a sitting. */
async function findBooked(
  tx: Db,
  { patientId, sittingId, date }: Pick<Booking, 'patientId' | 'sittingId' | 'date'>
) {
  const [booked] = await tx
    .select()
    .from(appointments)
    .where(
      and(
        eq(appointments.sittingId, sittingId),
        eq(appointments.date, date),
        eq(appointments.patientId, patientId),
        eq(appointments.status, 'booked')
      )
    );
  return booked;
}

const alreadyBooked = (name: string, tokenNo: number) =>
  new ConflictError(`${name} is already booked in this sitting, token ${tokenNo}.`);

/** Books the next token of a locked sitting, if there is a place on this day. */
async function giveToken(
  tx: Db,
  actor: Actor,
  sitting: Sitting,
  visit: Pick<AppointmentRow, 'patientId' | 'date' | 'visitType'> & {
    billId?: number | null;
  }
): Promise<Booked> {
  await assertBookable(tx, sitting, visit.date);
  const [taken] = await tx
    .select(placesTaken)
    .from(appointments)
    .where(
      and(eq(appointments.sittingId, sitting.id), eq(appointments.date, visit.date))
    );
  if (taken!.booked >= sitting.maxPatients) {
    throw new ConflictError('This sitting is full now. Choose another one.');
  }
  const [row] = await tx
    .insert(appointments)
    .values({
      ...visit,
      doctorId: sitting.doctorId,
      sittingId: sitting.id,
      tokenNo: (taken!.lastToken ?? 0) + 1,
      status: 'booked',
      assistantLinkId: actor.assistantLinkId ?? null,
      createdBy: actor.id,
      createdAt: new Date(),
    })
    .returning();
  return { appointmentId: row!.id, tokenNo: row!.tokenNo };
}

async function assertBookable(tx: Db, sitting: Sitting, date: string) {
  const today = istDate();
  if (date < today || date > addDays(today, DAYS_AHEAD)) {
    throw new ValidationError(
      `Choose a day from today to ${DAYS_AHEAD} days ahead.`,
      'date'
    );
  }
  if (sitting.weekday !== weekdayOf(date)) {
    throw new ValidationError('The doctor has no such sitting on this day.', 'date');
  }
  const [doctor] = await tx
    .select({ isActive: doctors.isActive })
    .from(doctors)
    .where(eq(doctors.id, sitting.doctorId));
  if (!sitting.isActive || !doctor!.isActive) {
    throw new ConflictError('This sitting has stopped. Choose another one.');
  }
  const [leave] = await tx
    .select({ id: doctorLeaves.id })
    .from(doctorLeaves)
    .where(and(eq(doctorLeaves.doctorId, sitting.doctorId), eq(doctorLeaves.date, date)));
  if (leave) throw new ConflictError('The doctor is away on this day.');
}

/** The consultation is added by itself; `lines` are what comes on top of it. */
export type VisitFee = Pick<
  CreateBillInput,
  'requestId' | 'discountPaise' | 'discountReason' | 'payments'
> & { lines: Extract<LineInput, { kind: 'service' | 'custom' }>[] };

/** Books and, unless `fee` is null, makes the bill: both are saved or neither. */
export async function bookVisit(
  db: Db,
  actor: Actor,
  { fee, ...booking }: Booking & { fee: VisitFee | null }
): Promise<Booked & { billId: number | null }> {
  assertCan(actor, 'appointment.manage');
  return db.transaction(async (tx) => {
    const booked = await bookAppointment(tx, actor, booking);
    if (!fee) return { ...booked, billId: null };
    const { appointmentId } = booked;
    const { billId } = await collectFee(tx, actor, { appointmentId, ...fee });
    return { ...booked, billId };
  });
}

/** Makes the bill of a booked visit. */
export async function collectFee(
  db: Db,
  actor: Actor,
  { appointmentId, lines, ...fee }: { appointmentId: number } & VisitFee
): Promise<CreatedBill> {
  assertCan(actor, 'bill.create.opd');
  const [visit] = await db
    .select()
    .from(appointments)
    .where(eq(appointments.id, appointmentId));
  if (!visit) throw new NotFoundError('Visit not found.');
  const { patientId, doctorId, visitType } = visit;
  return createBill(db, actor, {
    ...fee,
    type: 'opd',
    patientId,
    doctorId,
    appointmentId,
    lines: [{ kind: 'consultation', doctorId, visitType }, ...lines],
  });
}

export async function cancelAppointment(
  db: Db,
  actor: Actor,
  input: { appointmentId: number; reason: string }
): Promise<void> {
  assertCan(actor, 'appointment.manage');
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError('Write the reason for cancelling.', 'reason');
  await db.transaction(async (tx) => {
    const [visit] = await tx
      .select()
      .from(appointments)
      .where(eq(appointments.id, input.appointmentId))
      .for('no key update');
    if (!visit) throw new NotFoundError('Visit not found.');
    if (visit.status === 'cancelled') {
      throw new ConflictError('This visit is already cancelled.');
    }
    if (visit.billId !== null) {
      throw new ConflictError(
        'This visit has a bill. Ask the owner to cancel the bill first.'
      );
    }
    await tx
      .update(appointments)
      .set({
        status: 'cancelled',
        cancelledBy: actor.id,
        cancelledAt: new Date(),
        cancelReason: reason,
      })
      .where(eq(appointments.id, visit.id));
    await logAudit(tx, actor, 'appointment.cancel', 'appointment', visit.id);
  });
}

/** A visit and the sittings of its doctor, for choosing where to move it. */
export async function sittingsToMoveTo(
  db: Db,
  actor: Actor,
  { appointmentId }: { appointmentId: number }
): Promise<{ visit: Visit; today: string; sittings: OpenSitting[] }> {
  const visit = await getVisit(db, actor, appointmentId);
  const { today, doctors: bookable } = await openSittings(db, actor);
  const own = await db
    .select({ sittingId: appointments.sittingId, date: appointments.date })
    .from(appointments)
    .where(
      and(
        eq(appointments.patientId, visit.patient.id),
        eq(appointments.status, 'booked'),
        gte(appointments.date, today)
      )
    );
  // None when the doctor has left.
  const sittings = bookable.find(({ id }) => id === visit.doctor.id)?.sittings ?? [];
  return {
    visit,
    today,
    sittings: sittings.map((sitting) =>
      own.some((row) => row.sittingId === sitting.id && row.date === sitting.date)
        ? { ...sitting, closed: 'booked' }
        : sitting
    ),
  };
}

/**
 * Moves a visit to another sitting of the same doctor. The old row is cancelled, which
 * keeps its token from being given again and the visit from counting twice; a new row
 * takes over the type of visit and the bill. Not once its day is over: the patient may
 * have been seen, and a second visit would then be free.
 */
export async function moveVisit(
  db: Db,
  actor: Actor,
  input: { appointmentId: number; sittingId: number; date: string }
): Promise<Booked & { movedFrom: string }> {
  assertCan(actor, 'appointment.manage');
  const { appointmentId, sittingId, date } = input;
  return db.transaction(async (tx) => {
    const sitting = await lockSitting(tx, sittingId);
    const { patient } = await getVisit(tx, actor, appointmentId);
    // Also keeps the bill as it is: whoever bills or cancels one locks the patient.
    await lockPatient(tx, patient.id);
    const [visit] = await tx
      .select()
      .from(appointments)
      .where(eq(appointments.id, appointmentId))
      .for('no key update');
    const { doctorId, visitType, billId } = visit!;
    if (visit!.status === 'cancelled') {
      throw new ConflictError('This visit is already moved or cancelled.');
    }
    if (visit!.date < istDate()) {
      const refused = `This visit was on ${formatDay(visit!.date)}, so it cannot be moved. Book a new visit.`;
      throw new ConflictError(
        billId === null
          ? refused
          : `${refused} If the fee was paid, ask the owner for a refund or give a discount with a reason.`
      );
    }
    if (sitting.doctorId !== doctorId) {
      throw new ValidationError('Choose a sitting of the same doctor.', 'sittingId');
    }
    const booked = await findBooked(tx, { patientId: patient.id, sittingId, date });
    if (booked) throw alreadyBooked(patient.name, booked.tokenNo);

    const moved = await giveToken(tx, actor, sitting, {
      patientId: patient.id,
      date,
      visitType,
      billId,
    });
    await tx
      .update(appointments)
      .set({
        status: 'cancelled',
        billId: null,
        cancelledBy: actor.id,
        cancelledAt: new Date(),
        cancelReason: `Moved to ${formatDay(date)}, ${formatTime(sitting.startTime)}, token ${moved.tokenNo}`,
      })
      .where(eq(appointments.id, appointmentId));
    const [bill] =
      billId === null
        ? []
        : await tx
            .update(bills)
            .set({ appointmentId: moved.appointmentId })
            .where(eq(bills.id, billId))
            .returning({ billNo: bills.billNo });
    await logAudit(tx, actor, 'appointment.move', 'appointment', appointmentId, {
      movedToId: moved.appointmentId,
      fromDate: visit!.date,
      toDate: date,
      billNo: bill?.billNo,
    });
    return { ...moved, movedFrom: visit!.date };
  });
}

/**
 * The address that opens WhatsApp with the request for a Google review. Someone still has
 * to send it there, so it can be asked for again; the visit keeps the time of the last.
 */
export async function markReviewAsked(
  db: Db,
  actor: Actor,
  appointmentId: number
): Promise<{ whatsappUrl: string }> {
  assertCan(actor, 'appointment.manage');
  return db.transaction(async (tx) => {
    const { date, status, patient } = await getVisit(tx, actor, appointmentId);
    if (status === 'cancelled') throw new ConflictError('This visit is cancelled.');
    if (date > istDate()) throw new ConflictError('This visit is still to come.');
    if (!patient.phone) throw new ValidationError('This patient has no phone number.');
    const clinic = await getMessageSettings(tx);
    if (!clinic.reviewUrl) {
      throw new ValidationError(
        'Add the Google review link in Settings, Clinic details.'
      );
    }
    await tx
      .update(appointments)
      .set({ reviewAskedAt: new Date() })
      .where(eq(appointments.id, appointmentId));
    await logAudit(tx, actor, 'appointment.review_ask', 'appointment', appointmentId);
    const text = fillMessage(clinic.reviewMessage, {
      ...{ clinic: clinic.clinicName, phone: clinic.phone, link: clinic.reviewUrl },
      ...{ name: patient.name, patient_id: patient.uhid },
    });
    return { whatsappUrl: whatsAppUrl(patient.phone, text) };
  });
}

/** Closes one day of a doctor, or opens it again. Visits already booked stay booked. */
export async function setDoctorAway(
  db: Db,
  actor: Actor,
  { doctorId, date, isAway }: { doctorId: number; date: string; isAway: boolean }
): Promise<void> {
  assertCan(actor, 'leave.manage');
  if (date < istDate()) throw new ValidationError('This day is over.');
  if (isAway) {
    await db
      .insert(doctorLeaves)
      .values({ doctorId, date, createdBy: actor.id })
      .onConflictDoNothing();
  } else {
    await db
      .delete(doctorLeaves)
      .where(and(eq(doctorLeaves.doctorId, doctorId), eq(doctorLeaves.date, date)));
  }
}

export type Visit = {
  id: number;
  sittingId: number;
  date: string;
  startTime: string;
  tokenNo: number;
  visitType: VisitType;
  status: AppointmentRow['status'];
  cancelReason: string | null;
  doctor: { id: number; name: string };
  patient: Pick<
    typeof patients.$inferSelect,
    'id' | 'uhid' | 'name' | 'sex' | 'dob' | 'phone' | 'createdAt' | 'welcomedAt'
  >;
  /** The visit is not to come or cancelled, and there are a phone number and a link. */
  canAskReview: boolean;
  reviewAskedAt: Date | null;
  /** An assistant booked or moved it. */
  viaAssistant: boolean;
  /** What the consultation costs now, for a visit without a bill. */
  feePaise: number;
  bill:
    | (Pick<
        typeof bills.$inferSelect,
        'id' | 'billNo' | 'status' | 'onIpdAccount' | 'totalPaise' | 'paidPaise'
      > & { balancePaise: number })
    | null;
};

export async function getVisit(
  db: Db,
  actor: Actor,
  appointmentId: number
): Promise<Visit> {
  assertCan(actor, 'appointment.manage');
  const [visit] = await selectVisits(db, eq(appointments.id, appointmentId));
  if (!visit) throw new NotFoundError('Visit not found.');
  return visit;
}

export type OpdDoctor = {
  id: number;
  name: string;
  speciality: string;
  isAway: boolean;
  sittings: {
    id: number;
    startTime: string;
    endTime: string;
    maxPatients: number;
    /** By token, with the cancelled ones. */
    visits: Visit[];
  }[];
};

/**
 * The doctors who sit on this day, and those who no longer do but have visits booked on
 * it. `visitId`, which is open on screen, stays in the list even when it is cancelled.
 */
export async function listOpd(
  db: Db,
  actor: Actor,
  { date, visitId }: { date: string; visitId?: number }
): Promise<OpdDoctor[]> {
  assertCan(actor, 'appointment.manage');
  const visits = await selectVisits(db, eq(appointments.date, date));
  const leaves = await db
    .select({ doctorId: doctorLeaves.doctorId })
    .from(doctorLeaves)
    .where(eq(doctorLeaves.date, date));
  const rows = await db
    .select({ sitting: doctorSittings, doctor: doctors })
    .from(doctorSittings)
    .innerJoin(doctors, eq(doctors.id, doctorSittings.doctorId))
    .where(eq(doctorSittings.weekday, weekdayOf(date)))
    .orderBy(asc(doctors.sortOrder), asc(doctors.name), asc(doctorSittings.startTime));

  const byDoctor = new Map<number, OpdDoctor>();
  for (const { sitting, doctor } of rows) {
    const own = visits.filter((visit) => visit.sittingId === sitting.id);
    const isNeeded = own.some(({ id, status }) => status === 'booked' || id === visitId);
    if (!isNeeded && !(sitting.isActive && doctor.isActive)) continue;
    const { id, name, speciality } = doctor;
    const isAway = leaves.some((leave) => leave.doctorId === id);
    const entry = byDoctor.get(id) ?? { id, name, speciality, isAway, sittings: [] };
    byDoctor.set(id, entry);
    const { startTime, endTime, maxPatients } = sitting;
    entry.sittings.push({ id: sitting.id, startTime, endTime, maxPatients, visits: own });
  }
  return [...byDoctor.values()];
}

async function selectVisits(db: Db, which: SQL): Promise<Visit[]> {
  const rows = await db
    .select({
      id: appointments.id,
      sittingId: appointments.sittingId,
      date: appointments.date,
      tokenNo: appointments.tokenNo,
      visitType: appointments.visitType,
      status: appointments.status,
      cancelReason: appointments.cancelReason,
      reviewAskedAt: appointments.reviewAskedAt,
      viaAssistant: sql<boolean>`${appointments.assistantLinkId} is not null`,
      hasReviewLink: sql<boolean>`(select ${clinicSettings.reviewUrl} is not null from ${clinicSettings})`,
      startTime: doctorSittings.startTime,
      doctor: {
        id: doctors.id,
        name: doctors.name,
        newFeePaise: doctors.newFeePaise,
        followUpFeePaise: doctors.followUpFeePaise,
      },
      patient: {
        id: patients.id,
        uhid: patients.uhid,
        name: patients.name,
        sex: patients.sex,
        dob: patients.dob,
        phone: patients.phone,
        createdAt: patients.createdAt,
        welcomedAt: patients.welcomedAt,
      },
      bill: {
        id: bills.id,
        billNo: bills.billNo,
        status: bills.status,
        onIpdAccount: bills.onIpdAccount,
        totalPaise: bills.totalPaise,
        paidPaise: bills.paidPaise,
      },
    })
    .from(appointments)
    .innerJoin(doctorSittings, eq(doctorSittings.id, appointments.sittingId))
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .leftJoin(bills, eq(bills.id, appointments.billId))
    .where(which)
    .orderBy(asc(appointments.tokenNo));
  const today = istDate();
  return rows.map(({ bill, doctor, hasReviewLink, ...visit }) => ({
    ...visit,
    canAskReview:
      hasReviewLink &&
      visit.status === 'booked' &&
      visit.date <= today &&
      visit.patient.phone !== null,
    doctor: { id: doctor.id, name: doctor.name },
    feePaise: visit.visitType === 'new' ? doctor.newFeePaise : doctor.followUpFeePaise,
    bill: bill && { ...bill, balancePaise: bill.totalPaise - bill.paidPaise },
  }));
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 0 is Sunday, as in `doctor_sittings`. */
const weekdayOf = (isoDate: string) => new Date(isoDate).getUTCDay();
