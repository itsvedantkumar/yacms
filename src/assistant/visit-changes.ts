import { and, count as countRows, eq, inArray } from 'drizzle-orm';
import type { Actor } from '@/auth/permissions';
import { formatDay } from '@/components/format';
import type { Db } from '@/db/client';
import {
  appointments,
  doctorLeaves,
  doctors,
  doctorSittings,
  patients,
} from '@/db/schema';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { formatINR } from '@/domain/money';
import { WEEKDAYS } from '@/domain/sittings';
import {
  bookAppointment,
  cancelAppointment,
  followUpWindows,
  getVisit,
  moveVisit,
  setDoctorAway,
  type Visit,
} from '@/services/appointments';
import { logAudit } from '@/services/audit';
import {
  type Birth,
  findPatientByNumber,
  getPatient,
  updatePatient,
} from '@/services/patients';
import {
  ChangeRefused,
  type ChangeOf,
  count,
  forChange,
  type Numbered,
  ofType,
} from './changes';

/*
 * Visits, doctors' days off and corrections of patient details. No refusal here says a
 * patient's name: only the summary of a `prepare` that succeeds does.
 */

const VISITS_PER_DRAFT = 10;
const DETAILS_PER_DRAFT = 10;

type VisitType = Visit['visitType'];

/** Whom a change is about. Kept with the draft: ids and numbers, no name. */
export type Person = {
  position: number;
  patientId: number;
  patientNo: string;
  /** Of a visit to book. Settled by `prepare`, so that `save` books the fee shown. */
  visitType?: VisitType;
};
/** With the name before the draft, for the summary only. */
export type FoundPerson = Person & { patientName: string };

export type VisitsApplied = {
  booked: {
    position: number;
    visitId: number;
    patientNo: string;
    token: number;
    visitType: VisitType;
  }[];
  moved: { position: number; fromVisitId: number; visitId: number; token: number }[];
  cancelled: { position: number; visitId: number }[];
  /** One for each day. `booked` visits stay on it, counted after all other changes. */
  daysOff: (DayOff & { booked: number })[];
  patientsChanged: { position: number; patientNo: string }[];
};
type DayOff = {
  position: number;
  doctorId: number;
  date: string;
  away: boolean;
  /** False where it was so before. */
  isChanged: boolean;
};

/** Refuses the second change of the same thing, naming the first. */
function onlyOnce(what: string, advice: string) {
  const positions = new Map<number | string, number>();
  return (key: number | string, position: number) => {
    const earlier = positions.get(key);
    if (earlier !== undefined) {
      throw new ValidationError(`Change ${earlier} has the same ${what}. ${advice}`);
    }
    positions.set(key, position);
  };
}

/** What can be said about these changes without looking anything up. */
export async function checkVisitChanges(changes: Numbered[]): Promise<void> {
  const touched = [...ofType(changes, 'move_visit'), ...ofType(changes, 'cancel_visit')];
  if (ofType(changes, 'visit').length + touched.length > VISITS_PER_DRAFT) {
    throw new ChangeRefused(
      `At most ${VISITS_PER_DRAFT} visits fit in one prepare: booked, moved and cancelled ones together.`
    );
  }
  if (ofType(changes, 'patient_details').length > DETAILS_PER_DRAFT) {
    throw new ChangeRefused(
      `At most ${DETAILS_PER_DRAFT} corrections of patient details fit in one prepare.`
    );
  }
  const checkVisit = onlyOnce('visit', 'Move or cancel a visit once.');
  for (const { position, change } of touched.sort((a, b) => a.position - b.position)) {
    const { visitId } = change;
    await forChange(position, `visit ${visitId}`, () => checkVisit(visitId, position));
  }
  const checkDay = onlyOnce('doctor and day', 'Name each day once.');
  for (const { position, change } of ofType(changes, 'day_off')) {
    const { doctorId, dates } = change;
    await forChange(position, `doctor ${doctorId}`, () =>
      dates.forEach((date) => checkDay(`${doctorId} ${date}`, position))
    );
  }
}

export async function patientByNumber(db: Db, actor: Actor, patientNo: string) {
  const patient = await findPatientByNumber(db, actor, patientNo);
  if (patient) return patient;
  throw new NotFoundError(
    "No patient has this number. Ask the person to read it from the patient's card or a receipt."
  );
}

/** Everyone whose visits or details are to be changed, in the order of the changes. */
export async function findPeople(
  db: Db,
  actor: Actor,
  changes: Numbered[]
): Promise<FoundPerson[]> {
  const found: FoundPerson[] = [];
  const checkDetails = onlyOnce(
    'patient',
    'Put all corrections of one patient together.'
  );
  for (const { position, change } of changes) {
    const patient = await forChange(position, whatOf(change), async () => {
      if (change.type === 'move_visit' || change.type === 'cancel_visit') {
        return (await getVisit(db, actor, change.visitId)).patient;
      }
      if (change.type !== 'visit' && change.type !== 'patient_details') return null;
      const patient = await patientByNumber(db, actor, change.patientNo);
      if (change.type === 'patient_details') checkDetails(patient.id, position);
      return patient;
    });
    if (!patient) continue;
    const { id: patientId, uhid: patientNo } = patient;
    found.push({ position, patientId, patientNo, patientName: patient.name });
  }
  return found;
}

const whatOf = (change: Numbered['change']) =>
  'visitId' in change
    ? `visit ${change.visitId}`
    : change.type === 'patient_details'
      ? 'patient details'
      : change.type;

/**
 * First in the transaction, before `lockVisitRecords`. By doctor and day: two links that
 * mark the same days in another order would otherwise wait for each other.
 */
export async function applyDaysOff(
  tx: Db,
  actor: Actor,
  changes: Numbered[]
): Promise<DayOff[]> {
  const days = ofType(changes, 'day_off')
    .flatMap(({ position, change: { doctorId, dates, away } }) =>
      dates.map((date) => ({ position, doctorId, date, away }))
    )
    .sort((a, b) => a.doctorId - b.doctorId || (a.date < b.date ? -1 : 1));
  if (days.length === 0) return [];
  const doctorIds = [...new Set(days.map(({ doctorId }) => doctorId))];
  const known = await tx
    .select({ id: doctors.id })
    .from(doctors)
    .where(inArray(doctors.id, doctorIds));
  const leaves = await tx
    .select({ doctorId: doctorLeaves.doctorId, date: doctorLeaves.date })
    .from(doctorLeaves)
    .where(inArray(doctorLeaves.doctorId, doctorIds));
  const done: DayOff[] = [];
  for (const day of days) {
    const { position, doctorId, date, away } = day;
    await forChange(position, `doctor ${doctorId}, ${date}`, async () => {
      if (!known.some(({ id }) => id === doctorId)) {
        throw new NotFoundError('Doctor not found.');
      }
      await setDoctorAway(tx, actor, { doctorId, date, isAway: away });
      const wasAway = leaves.some(
        (leave) => leave.doctorId === doctorId && leave.date === date
      );
      const isChanged = wasAway !== away;
      if (isChanged) {
        const action = away ? 'doctor.away' : 'doctor.back';
        await logAudit(tx, actor, action, 'doctor', doctorId, { toDate: date });
      }
      done.push({ ...day, isChanged });
    });
  }
  return done.sort((a, b) => a.position - b.position);
}

/** After the visits of the draft, so that both the summary and `save` say what is left. */
export async function countBooked(
  tx: Db,
  daysOff: DayOff[]
): Promise<VisitsApplied['daysOff']> {
  if (daysOff.length === 0) return [];
  const { doctorId, date, status } = appointments;
  const visits = await tx
    .select({ doctorId, date, booked: countRows() })
    .from(appointments)
    .where(
      and(
        inArray(
          doctorId,
          daysOff.map((day) => day.doctorId)
        ),
        inArray(
          date,
          daysOff.map((day) => day.date)
        ),
        eq(status, 'booked')
      )
    )
    .groupBy(doctorId, date);
  return daysOff.map((day) => ({
    ...day,
    booked:
      visits.find((row) => row.doctorId === day.doctorId && row.date === day.date)
        ?.booked ?? 0,
  }));
}

/**
 * All sittings and then all patients that the draft touches, each by id and before any of
 * them changes: the order of `src/services/bills/locks.ts`. Unsorted, a draft and the desk
 * or another link could wait for each other for ever. Returns the doctor of each sitting.
 */
async function lockVisitRecords(
  tx: Db,
  changes: Numbered[],
  people: Person[]
): Promise<Map<number, number>> {
  const sittingIds = changes.flatMap(({ change }) => {
    if (change.type === 'visit' || change.type === 'move_visit') return change.sittingId;
    // Changed further on, when the patients are locked already.
    if (change.type !== 'doctor') return [];
    const { changeSittings = [], removeSittings = [] } = change;
    return [...changeSittings.map(({ sittingId }) => sittingId), ...removeSittings];
  });
  const sittings =
    sittingIds.length === 0
      ? []
      : await tx
          .select({ id: doctorSittings.id, doctorId: doctorSittings.doctorId })
          .from(doctorSittings)
          .where(inArray(doctorSittings.id, sittingIds))
          .orderBy(doctorSittings.id)
          .for('no key update');
  const patientIds = people.map(({ patientId }) => patientId);
  if (patientIds.length > 0) {
    await tx
      .select({ id: patients.id })
      .from(patients)
      .where(inArray(patients.id, patientIds))
      .orderBy(patients.id)
      .for('no key update');
  }
  return new Map(sittings.map(({ id, doctorId }) => [id, doctorId]));
}

/** Cancels first and then moves, so that others can take the places. */
export async function applyVisitChanges(
  tx: Db,
  actor: Actor,
  changes: Numbered[],
  people: Person[]
): Promise<Omit<VisitsApplied, 'daysOff'>> {
  const applied: Omit<VisitsApplied, 'daysOff'> = {
    ...{ booked: [], moved: [], cancelled: [], patientsChanged: [] },
  };
  // Also for a draft without visits: one that changes a doctor's sittings needs the order.
  const doctorOf = await lockVisitRecords(tx, changes, people);
  const personOf = new Map(people.map((person) => [person.position, person]));

  for (const { position, change } of ofType(changes, 'patient_details')) {
    const { patientId, patientNo } = personOf.get(position)!;
    await forChange(position, whatOf(change), () =>
      correctDetails(tx, actor, patientId, change)
    );
    applied.patientsChanged.push({ position, patientNo });
  }
  for (const { position, change } of ofType(changes, 'cancel_visit')) {
    const { visitId, reason } = change;
    await forChange(position, whatOf(change), async () => {
      assertNoBill(await getVisit(tx, actor, visitId));
      await cancelAppointment(tx, actor, { appointmentId: visitId, reason });
    });
    applied.cancelled.push({ position, visitId });
  }
  for (const { position, change } of ofType(changes, 'move_visit')) {
    const { visitId: fromVisitId, sittingId, date } = change;
    const { patientId } = personOf.get(position)!;
    const { appointmentId: visitId, tokenNo: token } = await forChange(
      position,
      whatOf(change),
      async () => {
        const visit = await getVisit(tx, actor, fromVisitId);
        assertNoBill(visit);
        if (visit.status === 'booked') {
          await assertNotBooked(tx, { patientId, sittingId, date });
        }
        return moveVisit(tx, actor, { appointmentId: fromVisitId, sittingId, date });
      }
    );
    applied.moved.push({ position, fromVisitId, visitId, token });
  }
  for (const { position, change } of ofType(changes, 'visit')) {
    const { patientId, patientNo, visitType: settled } = personOf.get(position)!;
    const { sittingId, date } = change;
    const booked = await forChange(position, whatOf(change), async () => {
      const doctorId = doctorOf.get(sittingId);
      if (doctorId === undefined) throw new NotFoundError('Sitting not found.');
      await assertNotBooked(tx, { patientId, sittingId, date });
      const visitType =
        settled ??
        change.visitType ??
        (await usualType(tx, actor, { patientId, doctorId, date }));
      const { appointmentId: visitId, tokenNo: token } = await bookAppointment(
        ...[tx, actor],
        { patientId, sittingId, date, visitType, openedAt: new Date() }
      );
      // The desk's own bookings are not in the log.
      const detail = { toDate: date };
      await logAudit(tx, actor, 'appointment.book', 'appointment', visitId, detail);
      return { visitId, token, visitType };
    });
    applied.booked.push({ position, patientNo, ...booked });
  }
  return applied;
}

function assertNoBill({ status, bill }: Visit): void {
  if (status === 'booked' && bill) {
    throw new ConflictError('This visit has a bill. Move or cancel it in the app.');
  }
}

/**
 * Before the services look: they would say the patient's name, and take a booking that the
 * same person made at the desk a moment ago for this one.
 */
async function assertNotBooked(
  tx: Db,
  { patientId, sittingId, date }: { patientId: number; sittingId: number; date: string }
): Promise<void> {
  const [booked] = await tx
    .select({ tokenNo: appointments.tokenNo })
    .from(appointments)
    .where(
      and(
        eq(appointments.sittingId, sittingId),
        eq(appointments.date, date),
        eq(appointments.patientId, patientId),
        eq(appointments.status, 'booked')
      )
    );
  if (!booked) return;
  throw new ConflictError(
    `This patient is already booked in this sitting, token ${booked.tokenNo}.`
  );
}

/** What the booking form suggests. */
async function usualType(
  tx: Db,
  actor: Actor,
  { patientId, doctorId, date }: { patientId: number; doctorId: number; date: string }
): Promise<VisitType> {
  const windows = await followUpWindows(tx, actor, { patientId });
  const isFollowUp = windows.some(
    (window) =>
      window.doctorId === doctorId && window.firstDay <= date && date <= window.lastDay
  );
  return isFollowUp ? 'follow_up' : 'new';
}

/** `updatePatient` replaces all details, so the others are given as they are. */
async function correctDetails(
  tx: Db,
  actor: Actor,
  patientId: number,
  change: ChangeOf<'patient_details'>
): Promise<void> {
  const present = await getPatient(tx, actor, patientId);
  const { dob, ageYears, ageMonths } = change;
  let birth: Birth | undefined;
  if (dob !== undefined) birth = { dob };
  else if (ageYears !== undefined) birth = { years: ageYears, months: ageMonths };
  await updatePatient(tx, actor, {
    patientId,
    name: change.name ?? present.name,
    sex: change.sex ?? present.sex,
    phone: change.phone ?? present.phone,
    address: change.address ?? present.address,
    guardianName: change.guardianName ?? present.guardianName,
    birth,
  });
}

// The summary

/** `Friday, 1 Jan 2027` */
function dayWords(isoDate: string): string {
  const weekday = new Date(isoDate).getUTCDay();
  return `${WEEKDAYS.find(({ value }) => value === weekday)!.long}, ${formatDay(isoDate)}`;
}

/**
 * The blocks of the summary, read at the end of the trial: a fee or an hour that the same
 * draft changes is shown as it will be.
 */
export async function describeVisitChanges(
  tx: Db,
  actor: Actor,
  changes: Numbered[],
  people: FoundPerson[],
  applied: VisitsApplied
): Promise<[string, string[]][]> {
  const nameOf = ({ patient }: Visit) => `${patient.name} (${patient.uhid})`;
  const start = ({ startTime }: Visit) => startTime.slice(0, 5);
  const placeOf = async (visit: Visit) => {
    const [sitting] = await tx
      .select({ endTime: doctorSittings.endTime })
      .from(doctorSittings)
      .where(eq(doctorSittings.id, visit.sittingId));
    const hours = `${start(visit)} to ${sitting!.endTime.slice(0, 5)}`;
    return `${dayWords(visit.date)}, ${hours}, token ${visit.tokenNo}`;
  };

  const booked: string[] = [];
  for (const { position, visitId, visitType } of applied.booked) {
    const visit = await getVisit(tx, actor, visitId);
    const type = visitType === 'new' ? 'new visit' : 'follow-up';
    booked.push(
      `${position}. ${nameOf(visit)}: ${visit.doctor.name}, ${await placeOf(visit)}, ${type}, ${formatINR(visit.feePaise)} to collect at the desk`
    );
  }
  const moved: string[] = [];
  for (const { position, fromVisitId, visitId } of applied.moved) {
    const from = await getVisit(tx, actor, fromVisitId);
    const to = await getVisit(tx, actor, visitId);
    moved.push(
      `${position}. ${nameOf(to)}: from ${dayWords(from.date)}, ${start(from)}, token ${from.tokenNo} to ${await placeOf(to)}, ${to.doctor.name}`
    );
  }
  const cancelled: string[] = [];
  for (const { position, visitId } of applied.cancelled) {
    const visit = await getVisit(tx, actor, visitId);
    cancelled.push(
      `${position}. ${nameOf(visit)}: ${visit.doctor.name}, ${dayWords(visit.date)}, ${start(visit)}, token ${visit.tokenNo}. Reason: ${visit.cancelReason}`
    );
  }
  return [
    ['Visits to book', booked],
    ['Visits to move', moved],
    ['Visits to CANCEL', cancelled],
    ["Doctors' days off", await daysOffLines(tx, applied.daysOff)],
    [
      'Patient details',
      ofType(changes, 'patient_details').map(({ position, change }) => {
        const person = people.find((entry) => entry.position === position)!;
        return `${position}. ${detailsLine(change, person)}`;
      }),
    ],
  ];
}

async function daysOffLines(
  tx: Db,
  daysOff: VisitsApplied['daysOff']
): Promise<string[]> {
  if (daysOff.length === 0) return [];
  const doctorIds = daysOff.map(({ doctorId }) => doctorId);
  const names = new Map(
    (
      await tx
        .select({ id: doctors.id, name: doctors.name })
        .from(doctors)
        .where(inArray(doctors.id, doctorIds))
    ).map(({ id, name }) => [id, name])
  );
  return daysOff.map((day) => {
    const { booked } = day;
    const before = day.isChanged ? '' : 'already ';
    const line = `${day.position}. ${names.get(day.doctorId)}: ${before}${day.away ? 'AWAY' : 'back'} on ${dayWords(day.date)}`;
    if (!day.away) return line;
    if (booked === 0) return `${line}. No visits are booked`;
    return booked === 1
      ? `${line}. 1 visit is booked and stays booked: call this patient`
      : `${line}. ${booked} visits are booked and stay booked: call these patients`;
  });
}

/**
 * Only the name has its old value, which the link may know. Of the others the new value
 * stands alone and nothing says whether it was so before: that would confirm a guess.
 */
function detailsLine(
  change: ChangeOf<'patient_details'>,
  { patientName, patientNo }: FoundPerson
): string {
  const { name, sex, dob, ageYears, ageMonths, phone, address, guardianName } = change;
  const age = [
    count(ageYears ?? 0, 'year'),
    ...(ageMonths ? [count(ageMonths, 'month')] : []),
  ].join(' ');
  const facts = [
    ...(name === undefined ? [] : [`name ${patientName} → ${name}`]),
    ...(sex === undefined ? [] : [`sex will be ${sex}`]),
    ...(ageYears === undefined ? [] : [`age will be ${age}`]),
    ...(dob === undefined ? [] : [`date of birth will be ${formatDay(dob)}`]),
    ...(phone === undefined ? [] : [`phone number will be ${phone}`]),
    ...(address === undefined ? [] : [`address will be ${address}`]),
    ...(guardianName === undefined ? [] : [`guardian will be ${guardianName}`]),
  ];
  return `${patientName} (${patientNo}): ${facts.join(', ')}`;
}

// The result

/** What `save` answers about these changes: ids and numbers, no names. */
export function visitsResult({
  booked,
  moved,
  cancelled,
  daysOff,
  patientsChanged,
}: VisitsApplied): { lines: [string, string[]][]; structured: Record<string, unknown> } {
  const lists = {
    visits: booked.map(({ visitId, patientNo, token }) => ({
      ...{ visitId, patientNo, token },
    })),
    moved: moved.map(({ fromVisitId, visitId, token }) => ({
      ...{ fromVisitId, visitId, token },
    })),
    cancelled: cancelled.map(({ visitId }) => visitId),
    daysOff: daysOff.map(({ doctorId, date, away, booked }) => ({
      ...{ doctorId, date, away, booked },
    })),
    patientsChanged: patientsChanged.map(({ patientNo }) => patientNo),
  };
  return {
    lines: [
      [
        'Visits booked',
        lists.visits.map(
          ({ visitId, patientNo, token }) =>
            `${patientNo}, token ${token} (visit id ${visitId})`
        ),
      ],
      [
        'Visits moved',
        lists.moved.map(
          ({ fromVisitId, visitId, token }) =>
            `visit id ${fromVisitId} is now visit id ${visitId}, token ${token}`
        ),
      ],
      ['Visits cancelled', lists.cancelled.map((visitId) => `visit id ${visitId}`)],
      [
        "Doctors' days off",
        lists.daysOff.map(({ doctorId, date, away, booked }) =>
          away
            ? `doctor id ${doctorId} away on ${date}, ${count(booked, 'visit')} booked`
            : `doctor id ${doctorId} back on ${date}`
        ),
      ],
      ['Patient details saved', lists.patientsChanged],
    ],
    structured: Object.fromEntries(
      Object.entries(lists).filter(([, entries]) => entries.length > 0)
    ),
  };
}
