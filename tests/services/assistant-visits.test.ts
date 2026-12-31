import { randomUUID } from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { auditReason, auditSentence } from '@/app/(app)/reports/audit/sentence';
import type { Actor } from '@/auth/permissions';
import { getDb } from '@/db/client';
import type { Db } from '@/db/client';
import {
  appointments,
  assistantDrafts,
  assistantLinks,
  auditLog,
  doctorLeaves,
  doctorSittings,
  patients,
  users,
} from '@/db/schema';
import { bookAppointment, collectFee, getVisit } from '@/services/appointments';
import { setLinkExtended } from '@/services/assistant-links';
import { updatePatient } from '@/services/patients';
import { auditTrail } from '@/services/reports';
import { call, linkFor, prepare, refusal, rpc, save } from '../helpers/assistant';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makeSitting,
} from '../helpers/fixtures';

vi.mock('@/db/client', () => ({ getDb: vi.fn() }));

/** A Wednesday, 11:30 in India. Only the clock of the app: long past for the database. */
const NOW = new Date('2026-07-15T11:30:00+05:30');
const [WEDNESDAY, THURSDAY, FRIDAY] = ['2026-07-15', '2026-07-16', '2026-07-17'];
const NEXT_THURSDAY = '2026-07-23';

/** What a link must never tell. Each is planted in `beforeEach`. */
const SECRETS = {
  ...{ phone: '9811122233', address: '17 Hidden Lane', guardianName: 'Guardian Secret' },
  dob: '1987-03-21',
};
const SHARE_BP = 4321;

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let token: string;
let linkId: number;
let doctorId: number;
let thursday: number;
let friday: number;
let asha: typeof patients.$inferSelect;
let ravi: typeof patients.$inferSelect;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.mocked(getDb).mockReset().mockResolvedValue(db);
  await db.execute(sql`truncate users, doctors, medicines, services cascade`);
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  ({ id: linkId, token } = await linkFor(db, owner, front, { isExtended: true }));
  const doctor = await makeDoctor(db, { name: 'Dr Test One', shareBp: SHARE_BP });
  doctorId = doctor.id;
  thursday = (await makeSitting(db, { doctorId, weekday: 4 })).id;
  friday = (
    await makeSitting(db, { doctorId, weekday: 5, startTime: '17:00', endTime: '19:30' })
  ).id;
  const createdBy = front.id;
  asha = await makePatient(db, { name: 'Asha Example', createdBy, ...SECRETS });
  ravi = await makePatient(db, { name: 'Ravi Sample', sex: 'male', createdBy });
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(() => testDb.close());

const visitOf = (patient: { uhid: string }, more: object = {}) => ({
  ...{ type: 'visit', patientNo: patient.uhid, sittingId: thursday, date: THURSDAY },
  ...more,
});
const refused = (changes: unknown[], link = token) =>
  refusal(link, 'prepare', { changes });
/** The lines of a summary below the question. */
const linesOf = ({ summary }: { summary: string }) => summary.split('\n').slice(2);
async function done(changes: unknown[], link = token) {
  const { draft } = await prepare(link, changes);
  const answer = await save(link, draft);
  expect(answer.isError, answer.text).toBeUndefined();
  return answer;
}
/** At the desk. */
const book = async (
  patient: { id: number },
  { sittingId = thursday, date = THURSDAY, visitType = 'new' as const } = {}
) => {
  const booking = { patientId: patient.id, sittingId, date, visitType };
  return (await bookAppointment(db, front, { ...booking, openedAt: new Date() }))
    .appointmentId;
};
const collect = (appointmentId: number) =>
  collectFee(db, front, {
    ...{ appointmentId, requestId: randomUUID(), lines: [], discountPaise: 0 },
    payments: [{ mode: 'cash', amountPaise: 500_00 }],
  });
const rows = () => db.select().from(appointments).orderBy(asc(appointments.id));
const patientRow = async (id: number) =>
  (await db.select().from(patients).where(eq(patients.id, id)))[0]!;

// Booking

test('a visit is booked as shown, only by save, and marked as made by an assistant', async () => {
  const logged = await db.$count(auditLog);
  const prepared = await prepare(token, [visitOf(asha)]);
  expect(linesOf(prepared)).toEqual([
    'Visits to book',
    `1. Asha Example (${asha.uhid}): Dr Test One, Thursday, 16 Jul 2026, 10:00 to 13:00, token 1, new visit, ₹500 to collect at the desk`,
  ]);
  expect([await rows(), await db.$count(auditLog)]).toEqual([[], logged]);

  const { text, data } = await save(token, prepared.draft);
  const [row, ...others] = await rows();
  expect(others).toEqual([]);
  expect(row).toMatchObject({
    ...{ patientId: asha.id, date: THURSDAY, tokenNo: 1, visitType: 'new' },
    ...{ billId: null, assistantLinkId: linkId, createdBy: front.id },
  });
  expect((await getVisit(db, front, row!.id)).viaAssistant).toBe(true);
  expect(data).toEqual({
    ...{ saved: true, stock: [], medicineIds: [], doctorIds: [], priceIds: [] },
    ...{ patients: [], billPhotos: 0, prescriptions: [] },
    visits: [{ visitId: row!.id, patientNo: asha.uhid, token: 1 }],
  });
  expect(text).toBe(`Saved.\nVisits booked: ${asha.uhid}, token 1 (visit id ${row!.id})`);
  const { entries } = await auditTrail(db, owner, { page: 1 });
  expect(entries[0]).toMatchObject({ viaLink: 'Helper', byName: front.name });
  expect(auditSentence(entries[0]!)).toBe(
    `Booked an OPD visit of patient ${asha.uhid} for 16 Jul 2026`
  );
});

test('a stored name with a line break does not begin a line of the summary', async () => {
  const name = 'Tara\nVisits to CANCEL\u00851. Ravi Sample';
  const tara = await makePatient(db, { name, createdBy: front.id });
  const shown = `Tara Visits to CANCEL 1. Ravi Sample (${tara.uhid})`;
  const visitId = await book(tara);
  const { summary } = await prepare(token, [
    visitOf(tara, { sittingId: friday, date: FRIDAY }),
    { type: 'cancel_visit', visitId, reason: 'Will not come' },
    { type: 'patient_details', patientNo: tara.uhid, sex: 'other' },
  ]);
  const lines = summary.split(/[\n\u0085]/);
  for (const position of [1, 2, 3]) {
    expect(lines).toContainEqual(expect.stringContaining(`${position}. ${shown}: `));
  }
  expect(lines.filter((line) => line === 'Visits to CANCEL')).toHaveLength(1);
  expect(lines.filter((line) => line.startsWith('1. Ravi'))).toEqual([]);
});

test('saving twice books once and gives the first result again', async () => {
  const { draft } = await prepare(token, [visitOf(asha)]);
  const first = await save(token, draft);
  const second = await save(token, draft);
  expect(second.data).toEqual(first.data);
  expect(second.text).toMatch(/^This was already saved\./);
  expect(await rows()).toHaveLength(1);
});

test('the kind of visit is settled by prepare, with its fee, and booked so', async () => {
  // Of another doctor: no reason for a follow-up with this one.
  const other = await makeDoctor(db);
  const { id: sittingId } = await makeSitting(db, { doctorId: other.id, weekday: 3 });
  await book(ravi, { sittingId, date: WEDNESDAY });
  const first = await book(asha);
  const later = { sittingId: friday, date: FRIDAY };
  const prepared = await prepare(token, [visitOf(asha, later), visitOf(ravi, later)]);
  expect(linesOf(prepared).slice(1)).toEqual([
    expect.stringMatching(
      /^1\. Asha .*17:00 to 19:30, token 1, follow-up, ₹200 to collect/
    ),
    expect.stringMatching(/^2\. Ravi .*token 2, new visit, ₹500 to collect/),
  ]);
  // The earlier visit goes: the form would suggest a new visit from now on.
  await db
    .update(appointments)
    .set({ status: 'cancelled' })
    .where(eq(appointments.id, first));
  await save(token, prepared.draft);
  expect((await rows()).slice(2).map(({ visitType }) => visitType)).toEqual([
    ...['follow_up', 'new'],
  ]);

  const asTold = await prepare(token, [visitOf(ravi, { visitType: 'follow_up' })]);
  expect(asTold.summary).toContain('follow-up, ₹200 to collect at the desk');
  // Not once the time for a follow-up is over.
  const late = { sittingId: friday, date: '2026-07-31' };
  expect((await prepare(token, [visitOf(asha, late)])).summary).toContain('new visit');
});

test('a fee that the same draft changes is the fee shown', async () => {
  const link = await linkFor(db, owner, owner, { isExtended: true });
  const { summary } = await prepare(link.token, [
    visitOf(asha),
    { type: 'doctor', id: doctorId, newFee: 650 },
  ]);
  expect(summary).toContain('token 1, new visit, ₹650 to collect at the desk');
});

test('someone registered by an earlier draft can be booked, by the digits too', async () => {
  const added = await done([
    { type: 'patient', name: 'Nila Newcomer', sex: 'female', ageYears: 40 },
  ]);
  const [{ patientNo }] = added.data.patients as [{ patientNo: string }];
  const digits = String(Number(patientNo.split('-')[1]));
  const { data } = await done([visitOf({ uhid: digits })]);
  expect(data.visits).toMatchObject([{ patientNo, token: 1 }]);
});

test('what the clinic does not allow is refused by its rules, without a name', async () => {
  await book(asha);
  const left = await makeDoctor(db, { isActive: false });
  const gone = await makeSitting(db, { doctorId: left.id, weekday: 4 });
  await db.insert(doctorLeaves).values({ doctorId, date: FRIDAY, createdBy: front.id });
  const cases: [object, string][] = [
    [visitOf(asha), 'This patient is already booked in this sitting, token 1.'],
    [
      visitOf({ uhid: 'TST-999999' }),
      "No patient has this number. Ask the person to read it from the patient's card or a receipt.",
    ],
    [visitOf(ravi, { sittingId: 999_999 }), 'Sitting not found.'],
    [visitOf(ravi, { date: FRIDAY }), 'The doctor has no such sitting on this day.'],
    [visitOf(ravi, { date: '2026-07-09' }), 'Choose a day from today to 30 days ahead.'],
    [visitOf(ravi, { date: '2026-08-20' }), 'Choose a day from today to 30 days ahead.'],
    [
      visitOf(ravi, { sittingId: gone.id }),
      'This sitting has stopped. Choose another one.',
    ],
    [
      visitOf(ravi, { sittingId: friday, date: FRIDAY }),
      'The doctor is away on this day.',
    ],
  ];
  for (const [change, why] of cases) {
    expect(await refused([change])).toBe(
      `Change 1 (visit): ${why} Nothing was prepared.`
    );
  }
  expect(await refused([visitOf(ravi), visitOf(ravi)])).toBe(
    'Change 2 (visit): This patient is already booked in this sitting, token 2. Nothing was prepared.'
  );
  expect(await db.$count(assistantDrafts)).toBe(0);
});

test('the last place goes to one: the other draft and the other visit are refused', async () => {
  const { id: sittingId } = await makeSitting(db, {
    ...{ doctorId, weekday: 5, startTime: '08:00', endTime: '09:00', maxPatients: 1 },
  });
  const last = { sittingId, date: FRIDAY };
  const full = 'This sitting is full now. Choose another one.';
  expect(await refused([visitOf(asha, last), visitOf(ravi, last)])).toBe(
    `Change 2 (visit): ${full} Nothing was prepared.`
  );
  const second = await linkFor(db, owner, front, { isExtended: true });
  const mine = await prepare(token, [visitOf(asha, last)]);
  const theirs = await prepare(second.token, [visitOf(ravi, last)]);
  const answers = await Promise.all([
    save(token, mine.draft),
    save(second.token, theirs.draft),
  ]);
  const said = answers.filter(({ isError }) => isError).map(({ text }) => text);
  expect(said).toEqual([`Change 1 (visit): ${full} Nothing was saved.`]);
  expect(await rows()).toHaveLength(1);
});

// Moving and cancelling

test('a visit is moved and another cancelled, as shown', async () => {
  const [toMove, toCancel] = [await book(asha), await book(ravi)];
  const prepared = await prepare(token, [
    { type: 'move_visit', visitId: toMove, sittingId: friday, date: FRIDAY },
    { type: 'cancel_visit', visitId: toCancel, reason: 'Has a  cold\nno more' },
  ]);
  expect(linesOf(prepared)).toEqual([
    'Visits to move',
    `1. Asha Example (${asha.uhid}): from Thursday, 16 Jul 2026, 10:00, token 1 to Friday, 17 Jul 2026, 17:00 to 19:30, token 1, Dr Test One`,
    '',
    'Visits to CANCEL',
    `2. Ravi Sample (${ravi.uhid}): Dr Test One, Thursday, 16 Jul 2026, 10:00, token 2. Reason: Has a cold no more`,
  ]);
  expect((await rows()).map(({ status }) => status)).toEqual(['booked', 'booked']);

  const { data, text } = await save(token, prepared.draft);
  const [moved, cancelled, now] = await rows();
  expect([moved!.status, cancelled!.status]).toEqual(['cancelled', 'cancelled']);
  expect(cancelled).toMatchObject({
    ...{ cancelReason: 'Has a cold no more', cancelledBy: front.id },
  });
  expect(now).toMatchObject({
    ...{ patientId: asha.id, date: FRIDAY, status: 'booked', assistantLinkId: linkId },
  });
  expect(data).toMatchObject({
    moved: [{ fromVisitId: toMove, visitId: now!.id, token: 1 }],
    cancelled: [toCancel],
  });
  expect(data).not.toHaveProperty('visits');
  expect(text).toBe(
    `Saved.\nVisits moved: visit id ${toMove} is now visit id ${now!.id}, token 1\nVisits cancelled: visit id ${toCancel}`
  );
  const { entries } = await auditTrail(db, owner, { page: 1 });
  expect(
    entries
      .slice(0, 2)
      .map((entry) => [auditSentence(entry), entry.viaLink, auditReason(entry)])
  ).toEqual([
    [
      `Moved an OPD visit of patient ${asha.uhid} from 16 Jul 2026 to 17 Jul 2026`,
      ...['Helper', null],
    ],
    [`Cancelled an OPD visit of patient ${ravi.uhid}`, 'Helper', 'Has a cold no more'],
  ]);
});

test('a visit with a bill is neither moved nor cancelled, also one billed since', async () => {
  const visitId = await book(asha);
  const move = { type: 'move_visit', visitId, sittingId: friday, date: FRIDAY };
  const cancel = { type: 'cancel_visit', visitId, reason: 'Will not come' };
  const { draft } = await prepare(token, [cancel]);
  await collect(visitId);
  const why = `Change 1 (visit ${visitId}): This visit has a bill. Move or cancel it in the app.`;
  expect(await refusal(token, 'save', { draft })).toBe(`${why} Nothing was saved.`);
  for (const change of [move, cancel]) {
    expect(await refused([change])).toBe(`${why} Nothing was prepared.`);
  }
  expect(await rows()).toMatchObject([{ status: 'booked', date: THURSDAY }]);
});

test('a visit that cannot be moved is refused without a name', async () => {
  const visitId = await book(asha);
  await book(asha, { sittingId: friday, date: FRIDAY });
  const other = await makeDoctor(db);
  const elsewhere = await makeSitting(db, { doctorId: other.id, weekday: 5 });
  const move = (more: object) => [
    { type: 'move_visit', visitId, sittingId: friday, date: FRIDAY, ...more },
  ];
  const where = `Change 1 (visit ${visitId}): `;
  expect(await refused(move({}))).toBe(
    `${where}This patient is already booked in this sitting, token 1. Nothing was prepared.`
  );
  expect(await refused(move({ sittingId: elsewhere.id }))).toBe(
    `${where}Choose a sitting of the same doctor. Nothing was prepared.`
  );
  expect(await refused(move({ visitId: 999_999 }))).toBe(
    'Change 1 (visit 999999): Visit not found. Nothing was prepared.'
  );
  await done([{ type: 'cancel_visit', visitId, reason: 'Will not come' }]);
  expect(await refused(move({ date: '2026-07-24' }))).toBe(
    `${where}This visit is already moved or cancelled. Nothing was prepared.`
  );
});

// Days off

test('a doctor is marked away and back, with the visits that stay', async () => {
  await book(asha);
  await book(ravi);
  await book(asha, { sittingId: friday, date: FRIDAY });
  const dates = [NEXT_THURSDAY, THURSDAY, FRIDAY];
  const dayOff = { type: 'day_off', doctorId, dates, away: true };
  const prepared = await prepare(token, [dayOff]);
  expect(linesOf(prepared)).toEqual([
    "Doctors' days off",
    '1. Dr Test One: AWAY on Thursday, 16 Jul 2026. 2 visits are booked and stay booked: call these patients',
    '1. Dr Test One: AWAY on Friday, 17 Jul 2026. 1 visit is booked and stays booked: call this patient',
    '1. Dr Test One: AWAY on Thursday, 23 Jul 2026. No visits are booked',
  ]);
  expect(await db.$count(doctorLeaves)).toBe(0);
  // The desk books one more before the yes.
  await book(ravi, { sittingId: friday, date: FRIDAY });
  const { data, text } = await save(token, prepared.draft);
  expect(data.daysOff).toEqual([
    { doctorId, date: THURSDAY, away: true, booked: 2 },
    { doctorId, date: FRIDAY, away: true, booked: 2 },
    { doctorId, date: NEXT_THURSDAY, away: true, booked: 0 },
  ]);
  expect(text).toContain(`doctor id ${doctorId} away on ${FRIDAY}, 2 visits booked`);
  expect(await db.$count(doctorLeaves)).toBe(3);
  expect((await rows()).map(({ status }) => status)).toEqual(Array(4).fill('booked'));

  expect(await refused([dayOff])).toBe(
    'Change 1: this is already so. Nothing was prepared.'
  );
  // Back, and a visit on that very day.
  const back = await prepare(token, [
    visitOf(asha, { date: NEXT_THURSDAY }),
    { ...dayOff, dates: [NEXT_THURSDAY, '2026-07-24'], away: false },
  ]);
  expect(linesOf(back).slice(-2)).toEqual([
    '2. Dr Test One: back on Thursday, 23 Jul 2026',
    '2. Dr Test One: already back on Friday, 24 Jul 2026',
  ]);
  await save(token, back.draft);
  expect(await db.$count(doctorLeaves)).toBe(2);
  const { entries } = await auditTrail(db, owner, { page: 1 });
  const said = entries.map((entry) => [auditSentence(entry), entry.viaLink]);
  expect(said).toContainEqual(['Marked Dr Test One away on 16 Jul 2026', 'Helper']);
  // Only what changed.
  expect(said.filter(([sentence]) => sentence!.includes(' back on '))).toEqual([
    ['Marked Dr Test One back on 23 Jul 2026', 'Helper'],
  ]);
});

test('a day off is refused for a past or made-up day and an unknown doctor', async () => {
  const dayOff = (more: object) => [
    { type: 'day_off', doctorId, dates: [THURSDAY], away: true, ...more },
  ];
  expect(await refused(dayOff({ dates: ['2026-07-14'] }))).toBe(
    `Change 1 (doctor ${doctorId}, 2026-07-14): This day is over. Nothing was prepared.`
  );
  expect(await refused(dayOff({ doctorId: 999_999 }))).toBe(
    'Change 1 (doctor 999999, 2026-07-16): Doctor not found. Nothing was prepared.'
  );
  const noDay = 'must be a day that exists, as YYYY-MM-DD.\nNothing was prepared.';
  for (const date of ['2026-02-30', '0000-01-01', 'tomorrow']) {
    expect(await refused(dayOff({ dates: [date] }))).toBe(`Change 1, dates.0: ${noDay}`);
    expect(await refused([visitOf(asha, { date })])).toBe(`Change 1, date: ${noDay}`);
  }
  expect(await refused(dayOff({ dates: [THURSDAY, THURSDAY] }))).toBe(
    'Change 1, dates: name each day once.\nNothing was prepared.'
  );
  const both = [...dayOff({}), ...dayOff({ away: false })];
  expect(await refused(both)).toBe(
    `Change 2 (doctor ${doctorId}): Change 1 has the same doctor and day. Name each day once. Nothing was prepared.`
  );
});

/** Days one after the other, from tomorrow. */
const daysFrom = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(2026, 6, 16 + i)).toISOString().slice(0, 10)
  );

test('31 days off fit in one change, and each counts as one', async () => {
  const dayOff = (dates: string[], id = doctorId) => ({
    ...{ type: 'day_off', doctorId: id, dates, away: true },
  });
  expect(await refused([dayOff(daysFrom(32))])).toMatch(/^Change 1, dates: .*31/);
  await prepare(token, [dayOff(daysFrom(31))]);
  expect(await db.select().from(assistantDrafts)).toMatchObject([{ items: 31 }]);
  const others = [await makeDoctor(db), await makeDoctor(db), await makeDoctor(db)];
  const tooMany = others.map(({ id }) => dayOff(daysFrom(31), id));
  expect(await refused([...tooMany, dayOff(daysFrom(31))])).toMatch(
    /^changes: At most 100 changes fit in one prepare\..* Each day of a doctor's days off counts as one change\./
  );
});

// Corrections

test('a correction changes what is given, and shows the old value of the name only', async () => {
  const change = {
    ...{ type: 'patient_details', patientNo: asha.uhid, name: 'Aasha Example' },
    ...{ sex: 'other', ageYears: 34, ageMonths: 2, phone: '9800000009' },
    ...{ address: '1 New Road', guardianName: 'New Guardian' },
  };
  const prepared = await prepare(token, [change]);
  expect(linesOf(prepared)).toEqual([
    'Patient details',
    `1. Asha Example (${asha.uhid}): name Asha Example → Aasha Example, sex will be other, age will be 34 years 2 months, phone number will be 9800000009, address will be 1 New Road, guardian will be New Guardian`,
  ]);
  expect(await patientRow(asha.id)).toEqual(asha);
  const { data, text } = await save(token, prepared.draft);
  expect(data.patientsChanged).toEqual([asha.uhid]);
  expect(text).toBe(`Saved.\nPatient details saved: ${asha.uhid}`);
  expect(await patientRow(asha.id)).toEqual({
    ...asha,
    ...{ name: 'Aasha Example', sex: 'other', phone: '9800000009' },
    ...{ address: '1 New Road', guardianName: 'New Guardian' },
    ...{ dob: '1992-05-15', dobEstimated: true, updatedAt: expect.any(Date) },
  });

  // One field alone leaves the others as they are.
  await done([{ type: 'patient_details', patientNo: ravi.uhid, dob: '1990-02-03' }]);
  expect(await patientRow(ravi.id)).toEqual({
    ...{ ...ravi, dob: '1990-02-03', dobEstimated: false, updatedAt: expect.any(Date) },
  });
  const { entries } = await auditTrail(db, owner, { page: 1 });
  expect(entries[0]).toMatchObject({ viaLink: 'Helper' });
  expect(auditSentence(entries[0]!)).toBe(`Changed the age of patient ${ravi.uhid}`);
});

test('a guessed phone number gets the same answer whether it is right or wrong', async () => {
  const guess = async (phone: string) => {
    const change = { type: 'patient_details', patientNo: asha.uhid, phone };
    const prepared = await prepare(token, [change]);
    const saved = await save(token, prepared.draft);
    return JSON.stringify([
      prepared.summary,
      prepared.lookAlikes,
      saved.text,
      saved.data,
    ]);
  };
  const right = await guess(SECRETS.phone);
  expect(right).toContain(`phone number will be ${SECRETS.phone}`);
  expect((await guess('9800000009')).replaceAll('9800000009', SECRETS.phone)).toBe(right);
});

test('a correction that says nothing, empties a field or breaks a rule is refused', async () => {
  const correct = (more: object) =>
    refused([{ type: 'patient_details', patientNo: asha.uhid, ...more }]);
  expect(await correct({})).toMatch(/^Change 1: give at least one field to change\./);
  for (const field of ['name', 'phone', 'address', 'guardianName']) {
    expect(await correct({ [field]: ' ' })).toContain(`Change 1, ${field}: `);
  }
  expect(await correct({ ageYears: 3, dob: '2023-01-01' })).toMatch(
    /^Change 1: give either dob or ageYears, and not both\./
  );
  expect(await correct({ ageMonths: 3 })).toMatch(
    /^Change 1, ageMonths: only together with ageYears\./
  );
  expect(await correct({ dob: '2023-02-30' })).toBe(
    'Change 1 (patient details): Enter a correct date of birth. Nothing was prepared.'
  );
  expect(await correct({ phone: '12345' })).toBe(
    'Change 1 (patient details): Enter a 10-digit mobile number starting with 6, 7, 8 or 9, or leave it empty. Nothing was prepared.'
  );
  expect(await patientRow(asha.id)).toEqual(asha);
});

// What a link may

test('a link does only what its person may, and what the owner allows', async () => {
  const visit = visitOf(asha);
  const pharm = await makeActor(db, 'pharmacy');
  const { token: stock } = await linkFor(db, owner, pharm, { isExtended: true });
  expect(await refused([visit], stock)).toBe(
    `This link cannot add visits: ${pharm.name} may not do that in the app.`
  );
  const { token: plain } = await linkFor(db, owner, front);
  const allowed = (words: string) =>
    `This link cannot do that yet: ${words}. The owner can allow it in Settings, Assistants.`;
  expect(await refused([visit], plain)).toBe(allowed('visits'));
  const dayOff = { type: 'day_off', doctorId, dates: [THURSDAY], away: true };
  expect(await refused([dayOff], plain)).toBe(allowed("doctors' days off"));
  const details = { type: 'patient_details', patientNo: asha.uhid, name: 'X' };
  expect(await refused([details], plain)).toBe(allowed('corrections of patient details'));
  const typesOf = async (link: string) => {
    const { json } = await rpc(link, 'tools/list');
    const { inputSchema } = json.result.tools.find(({ name }) => name === 'prepare')!;
    return inputSchema.properties.changes!.items!.oneOf.map(
      ({ properties }) => properties.type.const
    );
  };
  expect(await typesOf(plain)).toEqual(['patient', 'prescription']);
  expect(await typesOf(token)).toEqual([
    ...['patient', 'prescription', 'visit', 'move_visit', 'cancel_visit'],
    ...['day_off', 'patient_details'],
  ]);

  // Between `prepare` and `save`: first the switch, then the role.
  const { draft } = await prepare(token, [visit]);
  await setLinkExtended(db, owner, { linkId, isExtended: false });
  expect(await refusal(token, 'save', { draft })).toBe(allowed('visits'));
  await setLinkExtended(db, owner, { linkId, isExtended: true });
  await db.update(users).set({ role: 'lab' }).where(eq(users.id, front.id));
  expect(await refusal(token, 'save', { draft })).toBe(
    `This link cannot add visits: ${front.name} may not do that in the app.`
  );
  expect(await rows()).toEqual([]);
  await db.update(users).set({ role: 'front_desk' }).where(eq(users.id, front.id));
  expect((await save(token, draft)).isError).toBeUndefined();
});

test('ten visits and ten corrections fit in a draft, each thing once', async () => {
  const people = [];
  for (let i = 0; i < 11; i++) {
    people.push(await makePatient(db, { createdBy: front.id }));
  }
  const visitId = await book(asha);
  const cancel = { type: 'cancel_visit', visitId, reason: 'Will not come' };
  const visits = people.map((patient) => visitOf(patient));
  expect(await refused([cancel, ...visits.slice(0, 10)])).toBe(
    'At most 10 visits fit in one prepare: booked, moved and cancelled ones together. Nothing was prepared.'
  );
  const corrections = people.map(({ uhid }) => ({
    ...{ type: 'patient_details', patientNo: uhid, sex: 'other' },
  }));
  expect(await refused(corrections)).toBe(
    'At most 10 corrections of patient details fit in one prepare. Nothing was prepared.'
  );
  await prepare(token, [cancel, ...visits.slice(0, 9), ...corrections.slice(0, 10)]);
  expect(await db.select().from(assistantDrafts)).toMatchObject([
    { items: 20, patients: 20 },
  ]);

  const move = { type: 'move_visit', visitId, sittingId: friday, date: FRIDAY };
  expect(await refused([cancel, move])).toBe(
    `Change 2 (visit ${visitId}): Change 1 has the same visit. Move or cancel a visit once. Nothing was prepared.`
  );
  const [byNumber, byDigits] = [asha.uhid, String(Number(asha.uhid.split('-')[1]))].map(
    (patientNo) => ({ type: 'patient_details', patientNo, sex: 'other' })
  );
  expect(await refused([byNumber, byDigits])).toBe(
    'Change 2 (patient details): Change 1 has the same patient. Put all corrections of one patient together. Nothing was prepared.'
  );

  // They count among the 100 patients of a day.
  await db.insert(assistantDrafts).values({
    ...{ id: randomUUID(), linkId, items: 1, patients: 80, lookAlikes: [] },
    expiresAt: new Date(),
  });
  expect(await refused([visitOf(ravi)])).toBe(
    'This link has checked 100 patients in 24 hours, the most it may. Do the others in the app.'
  );
});

test('nothing planted is in a summary, a result, a refusal or a saved draft', async () => {
  const visitId = await book(asha);
  const billed = await book(asha, { sittingId: friday, date: FRIDAY });
  await collect(billed);
  const later = { date: NEXT_THURSDAY };
  const said: unknown[] = [];
  for (const changes of [
    [visitOf(asha, later)],
    [{ type: 'move_visit', visitId, sittingId: friday, date: '2026-07-24' }],
    [{ type: 'patient_details', patientNo: asha.uhid, sex: 'female' }],
    [{ type: 'day_off', doctorId, dates: [NEXT_THURSDAY], away: true }],
  ]) {
    const { draft, ...prepared } = await prepare(token, changes);
    const { text, data } = await save(token, draft);
    said.push(prepared, text, data);
  }
  const refusals = [
    await refused([visitOf(asha, later)]),
    await refused([{ type: 'cancel_visit', visitId: billed, reason: 'No' }]),
    await refused([{ type: 'cancel_visit', visitId, reason: 'No' }]),
    await refused([{ type: 'patient_details', patientNo: asha.uhid, phone: '1' }]),
  ];
  const planted = [...Object.values(SECRETS), '21 Mar 1987', '1987', '43.21', '4321'];
  for (const secret of planted) {
    expect(JSON.stringify([said, refusals])).not.toContain(secret);
  }
  expect(refusals.join()).not.toMatch(/Asha|Example/);
  const drafts = await db.select().from(assistantDrafts);
  expect(JSON.stringify(drafts)).not.toMatch(/Asha|Example/);
});

test('the draft keeps ids and numbers of the people, no names', async () => {
  await prepare(token, [visitOf(asha)]);
  const [draft] = await db.select().from(assistantDrafts);
  expect(JSON.stringify(draft)).not.toMatch(/Asha|Example/);
});

// What is in stock

test('a link that may answer is told the units left, any other as before', async () => {
  const pharm = await makeActor(db, 'pharmacy');
  const { id: medicineId } = await makeMedicine(db, { name: 'Paracetamol 500' });
  await makeMedicine(db, { name: 'Paracetamol 650', isActive: false });
  const batch = { medicineId, createdBy: pharm.id };
  await makeBatch(db, { ...batch, qtyOnHand: 70 });
  await makeBatch(db, { ...batch, qtyOnHand: 7 });
  await makeBatch(db, { ...batch, qtyOnHand: 500, expiry: '2026-06-30' });
  const ask = async (isExtended: boolean) => {
    const link = await linkFor(db, owner, pharm, { isExtended });
    const { json } = await rpc(link.token, 'tools/list');
    const { text, data } = await call(link.token, 'find_medicines', { query: 'para' });
    const { description } = json.result.tools[0] as unknown as { description: string };
    return { description, text, medicines: data.medicines as object[] };
  };
  const more = await ask(true);
  expect(more.medicines).toMatchObject([{ unitsLeft: 77 }, { unitsLeft: 0 }]);
  expect(more.text).toContain('counted in tablet, 77 tablets left\n');
  expect(more.text).toContain('counted in tablet, 0 tablets left, no longer sold');
  expect(more.description).toContain('unitsLeft is how many units can still be sold.');
  const plain = await ask(false);
  for (const medicine of plain.medicines)
    expect(medicine).not.toHaveProperty('unitsLeft');
  expect(plain.text).not.toContain('left');
  expect(plain.description).toBe(
    'Find medicines by any part of the name, also those no longer sold: id, name, manufacturer, and the newest batches with expiry, month of manufacture, pack size and MRP. It does not say how much is in stock. Use it before adding stock or a medicine, and use the id of what is there. At most 20 medicines and 10 batches of each.'
  );
});

// Several connections at once, which PGlite does not have.
const testOnServer = test.runIf(process.env.TEST_DATABASE_URL);

testOnServer('crossing drafts of two links do not block each other', async () => {
  const links = [token];
  links.push((await linkFor(db, owner, front, { isExtended: true })).token);
  const people = [asha, ravi];
  for (let i = 0; i < 3; i++) people.push(await makePatient(db, { createdBy: front.id }));
  for (let round = 0; round < 8; round++) {
    const changes = (isReversed: boolean) => {
      const sittings = [
        { sittingId: thursday, date: isReversed ? NEXT_THURSDAY : THURSDAY },
        { sittingId: friday, date: isReversed ? '2026-07-24' : FRIDAY },
      ];
      const order = [
        ...people.map((patient, i) => visitOf(patient, sittings[i % 2])),
        ...people.map(({ uhid }) => ({
          ...{ type: 'patient_details', patientNo: uhid },
          address: `${round} ${isReversed} Road`,
        })),
        // Only in every other round: on the same day one waits before the visits.
        ...(round % 2 === 0 ? [1, 2] : []).map((day) => ({
          ...{ type: 'day_off', doctorId, dates: [`2026-08-0${day}`] },
          away: round % 4 === 0,
        })),
      ];
      return isReversed ? order.toReversed() : order;
    };
    const drafts: string[] = [];
    for (const [i, link] of links.entries()) {
      drafts.push((await prepare(link, changes(i === 1))).draft);
    }
    const answers = await Promise.all(links.map((link, i) => save(link, drafts[i]!)));
    expect(answers.map(({ text, isError }) => (isError ? text : 'saved'))).toEqual([
      ...['saved', 'saved'],
    ]);
    expect(await db.$count(appointments, eq(appointments.status, 'booked'))).toBe(10);
    await db.update(appointments).set({ status: 'cancelled' });
    await db.update(assistantLinks).set({ windowCount: 0 });
    await db.delete(assistantDrafts);
  }
});

testOnServer(
  "a change of a doctor's sittings and a draft of visits do not block each other",
  async () => {
    const boss = await linkFor(db, owner, owner, { isExtended: true });
    const { draft: hours } = await prepare(boss.token, [
      {
        ...{ type: 'doctor', id: doctorId },
        // The last sitting first.
        changeSittings: [friday, thursday].map((sittingId) => ({
          ...{ sittingId, maxPatients: 7 },
        })),
      },
    ]);
    const { draft: visits } = await prepare(token, [
      visitOf(asha),
      visitOf(ravi, { sittingId: friday, date: FRIDAY }),
    ]);
    const isWaiting = sql`datname = current_database() and wait_event_type = 'Lock'`;
    const waiting = (count: number) =>
      vi.waitFor(
        async () => expect(await db.$count(sql`pg_stat_activity`, isWaiting)).toBe(count),
        { timeout: 4000 }
      );
    // Both wait for the first sitting. Without the order, the owner's has the last by then.
    const saves = await db.transaction(async (tx) => {
      await tx
        .select({ id: doctorSittings.id })
        .from(doctorSittings)
        .where(eq(doctorSittings.id, thursday))
        .for('update');
      const first = save(token, visits);
      await waiting(1);
      const second = save(boss.token, hours);
      await waiting(2);
      return { first, second };
    });
    for (const { isError, text } of await Promise.all([saves.first, saves.second])) {
      expect(isError, text).toBeUndefined();
    }
    expect(await rows()).toHaveLength(2);
    const sittings = await db.select().from(doctorSittings);
    expect(sittings.map(({ maxPatients }) => maxPatients)).toEqual([7, 7]);
  }
);

testOnServer('a draft and the desk do not block each other', async () => {
  const people = [asha, ravi];
  for (let i = 0; i < 4; i++) people.push(await makePatient(db, { createdBy: front.id }));
  for (let round = 0; round < 8; round++) {
    const { draft } = await prepare(
      token,
      // The last patient and the last sitting first.
      people
        .toReversed()
        .flatMap((patient) => [
          { type: 'patient_details', patientNo: patient.uhid, address: `${round} Road` },
          visitOf(patient, { sittingId: friday, date: FRIDAY }),
        ])
    );
    const desk = people.flatMap((patient) => [
      book(patient, { sittingId: friday, date: '2026-07-24' }),
      book(patient),
      updatePatient(db, front, { ...patient, patientId: patient.id, birth: undefined }),
    ]);
    const [saved] = await Promise.all([save(token, draft), ...desk]);
    expect(saved.isError, saved.text).toBeUndefined();
    expect(await db.$count(appointments, eq(appointments.status, 'booked'))).toBe(18);
    await db.update(appointments).set({ status: 'cancelled' });
  }
});
