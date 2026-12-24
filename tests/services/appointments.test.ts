import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { appointments, auditLog, bills, doctors, doctorSittings } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ConflictError, ForbiddenError, ValidationError } from '@/domain/errors';
import {
  bookAppointment,
  type Booking,
  bookVisit,
  cancelAppointment,
  collectFee,
  followUpWindows,
  getVisit,
  listOpd,
  moveVisit,
  openSittings,
  setDoctorAway,
  sittingsToMoveTo,
} from '@/services/appointments';
import { cancelBill, createBill, getBill } from '@/services/bills';
import { doctorWise } from '@/services/reports';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeDoctor,
  makePatient,
  makeService,
  makeSitting,
} from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let doctorId: number;
let sittingId: number;
let patientId: number;

const inDays = (days: number) => istDate(new Date(Date.now() + days * 86_400_000));
const newPatient = async () => (await makePatient(db, { createdBy: front.id })).id;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
});
afterAll(() => testDb.close());
beforeEach(async () => {
  // Noon in India, so that no test runs across midnight.
  setClock('2026-12-23T12:00:00+05:30');
  doctorId = (await makeDoctor(db)).id;
  sittingId = (await makeSitting(db, { doctorId, maxPatients: 3 })).id;
  patientId = await newPatient();
});
afterEach(() => {
  vi.useRealTimers();
});

function setClock(time: string) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(time) });
}

const booking = (change: Partial<Booking> = {}): Booking => ({
  patientId,
  sittingId,
  date: istDate(),
  visitType: 'new',
  openedAt: new Date(),
  ...change,
});
const book = (change?: Partial<Booking>) => bookAppointment(db, front, booking(change));
const fee = () => ({
  requestId: randomUUID(),
  lines: [],
  discountPaise: 0,
  payments: [{ mode: 'cash' as const, amountPaise: 50_000 }],
});
const bookable = async () =>
  (await openSittings(db, front)).doctors.find((doctor) => doctor.id === doctorId);
const sittingOn = async (date: string) =>
  (await bookable())!.sittings.find((sitting) => sitting.date === date);

describe('booking', () => {
  test('20 bookings at once into 3 places give tokens 1, 2 and 3', async () => {
    const patientIds: number[] = [];
    for (let i = 0; i < 20; i++) patientIds.push(await newPatient());
    const results = await Promise.allSettled(
      patientIds.map((id) => book({ patientId: id }))
    );
    const tokens: number[] = [];
    for (const result of results) {
      if (result.status === 'fulfilled') tokens.push(result.value.tokenNo);
      else expect(result.reason).toBeInstanceOf(ConflictError);
    }
    expect(tokens.sort()).toEqual([1, 2, 3]);
    expect(await sittingOn(istDate())).toMatchObject({ booked: 3, closed: 'full' });
  });

  test('a doctor who is away cannot be booked until that is undone', async () => {
    const day = { doctorId, date: istDate() };
    await setDoctorAway(db, front, { ...day, isAway: true });
    await setDoctorAway(db, front, { ...day, isAway: true });
    expect(await sittingOn(istDate())).toMatchObject({ closed: 'away' });
    await expect(book()).rejects.toThrow('The doctor is away on this day.');
    // Only that one day.
    expect((await book({ date: inDays(7) })).tokenNo).toBe(1);

    await setDoctorAway(db, front, { ...day, isAway: false });
    expect((await book()).tokenNo).toBe(1);
    await expect(
      setDoctorAway(db, front, { doctorId, date: inDays(-1), isAway: true })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  test('goes from today to 30 days ahead, on the weekday of the sitting', async () => {
    await expect(book({ date: inDays(-7) })).rejects.toBeInstanceOf(ValidationError);
    await expect(book({ date: inDays(35) })).rejects.toBeInstanceOf(ValidationError);
    await expect(book({ date: inDays(1) })).rejects.toBeInstanceOf(ValidationError);

    const weekdayIn = (days: number) => new Date(inDays(days)).getUTCDay();
    const last = await makeSitting(db, { doctorId, weekday: weekdayIn(30) });
    expect((await book({ sittingId: last.id, date: inDays(30) })).tokenNo).toBe(1);
    expect(await sittingOn(inDays(30))).toMatchObject({ booked: 1, nextToken: 2 });
    const tooLate = await makeSitting(db, { doctorId, weekday: weekdayIn(31) });
    expect(await sittingOn(inDays(31))).toBeUndefined();
    await expect(
      book({ sittingId: tooLate.id, date: inDays(31) })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  test('today is the day in India, and stays open until midnight', async () => {
    const date = '2026-12-23';
    // Still the 22nd in UTC.
    setClock(`${date}T00:10:00+05:30`);
    expect((await openSittings(db, front)).today).toBe(date);
    expect((await book({ date })).tokenNo).toBe(1);

    setClock(`${date}T23:50:00+05:30`);
    expect(await sittingOn(date)).toMatchObject({ isOver: true, closed: null });
    expect((await book({ patientId: await newPatient(), date })).tokenNo).toBe(2);

    setClock('2026-12-24T00:10:00+05:30');
    await expect(book({ patientId: await newPatient(), date })).rejects.toBeInstanceOf(
      ValidationError
    );
  });

  test('a cancelled token is not given again, but its place is', async () => {
    const { appointmentId } = await book();
    await cancelAppointment(db, front, { appointmentId, reason: 'Not coming' });
    expect((await book()).tokenNo).toBe(2);
    expect((await book({ patientId: await newPatient() })).tokenNo).toBe(3);
    expect((await book({ patientId: await newPatient() })).tokenNo).toBe(4);
    await expect(book({ patientId: await newPatient() })).rejects.toThrow('full');
  });

  test('a patient is booked once in a sitting', async () => {
    await book();
    setClock('2026-12-23T12:05:00+05:30');
    await expect(book()).rejects.toThrow('already booked in this sitting, token 1');
    const evening = { doctorId, startTime: '17:00', endTime: '19:00' };
    const later = await makeSitting(db, evening);
    expect((await book({ sittingId: later.id })).tokenNo).toBe(1);
  });

  test('the same form sent twice books once, even for the last place', async () => {
    await book({ patientId: await newPatient() });
    await book({ patientId: await newPatient() });
    const form = booking();
    const [first, second] = await Promise.all([
      bookAppointment(db, front, form),
      bookAppointment(db, front, form),
    ]);
    expect(first).toEqual(second);
    expect(first.tokenNo).toBe(3);
  });

  test('a sitting or doctor that has stopped cannot be booked', async () => {
    const thisDoctor = eq(doctors.id, doctorId);
    await db.update(doctors).set({ isActive: false }).where(thisDoctor);
    await expect(book()).rejects.toBeInstanceOf(ConflictError);
    expect(await bookable()).toBeUndefined();
    await db.update(doctors).set({ isActive: true }).where(thisDoctor);
    await stopSitting();
    await expect(book()).rejects.toBeInstanceOf(ConflictError);
    expect((await bookable())!.sittings).toEqual([]);
  });
});

const stopSitting = () =>
  db
    .update(doctorSittings)
    .set({ isActive: false })
    .where(eq(doctorSittings.id, sittingId));

describe('follow-up', () => {
  test('is from the last new visit until the end of the window', async () => {
    const { appointmentId } = await book();
    const window = { doctorId, firstDay: '2026-12-23', lastDay: '2026-12-30' };
    expect(await followUpWindows(db, front, { patientId })).toEqual([window]);

    // A follow-up visit does not make the window longer.
    setClock('2026-12-30T23:50:00+05:30');
    await book({ visitType: 'follow_up' });
    expect(await followUpWindows(db, front, { patientId })).toEqual([window]);
    setClock('2026-12-31T00:10:00+05:30');
    expect(await followUpWindows(db, front, { patientId })).toEqual([]);

    setClock('2026-12-24T12:00:00+05:30');
    await cancelAppointment(db, front, { appointmentId, reason: 'Did not come' });
    expect(await followUpWindows(db, front, { patientId })).toEqual([]);
  });

  test('is billed at the follow-up fee', async () => {
    const { billId } = await bookVisit(db, front, {
      ...booking({ visitType: 'follow_up' }),
      fee: { ...fee(), payments: [] },
    });
    const { bill, items } = await getBill(db, front, billId!);
    expect(bill.totalPaise).toBe(20_000);
    expect(items[0]!.description).toMatch(/^Follow-up consultation/);
  });

  test('is in the audit log when no new visit allows it', async () => {
    const overrides = () =>
      db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, 'appointment.follow_up_override'));
    const before = (await overrides()).length;
    const { appointmentId } = await book({ visitType: 'follow_up' });
    expect((await overrides()).slice(before)).toMatchObject([
      {
        userId: front.id,
        entity: 'appointment',
        entityId: appointmentId,
        detail: { followUpDays: 7 },
      },
    ]);

    // Within the seven days it is what it says, on the first and on the last of them.
    patientId = await newPatient();
    await book();
    const evening = { doctorId, startTime: '17:00', endTime: '19:00' };
    const { id: later } = await makeSitting(db, evening);
    await book({ sittingId: later, visitType: 'follow_up' });
    await book({ date: inDays(7), visitType: 'follow_up' });
    expect(await overrides()).toHaveLength(before + 1);
    // One day too late, and with a doctor who has never seen the patient.
    const nextDay = await makeSitting(db, {
      ...{ doctorId, weekday: new Date(inDays(8)).getUTCDay() },
    });
    const late = { sittingId: nextDay.id, date: inDays(8) };
    await book({ ...late, visitType: 'follow_up' });
    const other = await makeSitting(db, { doctorId: (await makeDoctor(db)).id });
    await book({ sittingId: other.id, visitType: 'follow_up' });
    expect(await overrides()).toHaveLength(before + 3);
  });

  test('at no charge still makes a bill', async () => {
    const free = await makeDoctor(db, { followUpFeePaise: 0 });
    const sitting = await makeSitting(db, { doctorId: free.id });
    const { billId } = await bookVisit(db, front, {
      ...booking({ sittingId: sitting.id, visitType: 'follow_up' }),
      fee: { ...fee(), payments: [] },
    });
    const { bill, tokenNo } = await getBill(db, front, billId!);
    expect(bill).toMatchObject({ totalPaise: 0, balancePaise: 0 });
    expect(tokenNo).toBe(1);
  });
});

describe('the fee', () => {
  test('is collected with the booking, or neither is saved', async () => {
    const dressing = await makeService(db, { pricePaise: 10_000 });
    const lines = [{ kind: 'service' as const, serviceId: dressing.id, qty: 2 }];
    const tooMuch = [{ mode: 'cash' as const, amountPaise: 70_001 }];
    await expect(
      bookVisit(db, front, { ...booking(), fee: { ...fee(), lines, payments: tooMuch } })
    ).rejects.toThrow('more than the balance');
    expect(await sittingOn(istDate())).toMatchObject({ booked: 0, nextToken: 1 });

    const visit = await bookVisit(db, front, { ...booking(), fee: { ...fee(), lines } });
    const { bill, items, tokenNo } = await getBill(db, front, visit.billId!);
    expect(items.map((item) => item.kind)).toEqual(['consultation', 'service']);
    expect(bill).toMatchObject({ totalPaise: 70_000, paidPaise: 50_000, doctorId });
    expect(tokenNo).toBe(visit.tokenNo);
  });

  test('is collected once when the form is sent twice', async () => {
    const form = { ...booking(), fee: fee() };
    const [first, second] = await Promise.all([
      bookVisit(db, front, form),
      bookVisit(db, front, form),
    ]);
    expect(first).toEqual(second);
    expect(await db.$count(bills, eq(bills.patientId, patientId))).toBe(1);
  });

  test('can be collected later, once, always with the consultation', async () => {
    const { appointmentId, billId } = await bookVisit(db, front, {
      ...booking(),
      fee: null,
    });
    expect(billId).toBeNull();
    expect(await getVisit(db, front, appointmentId)).toMatchObject({
      bill: null,
      feePaise: 50_000,
    });
    const form = { appointmentId, ...fee() };
    const collected = await collectFee(db, front, form);
    expect(await collectFee(db, front, form)).toEqual(collected);
    await expect(collectFee(db, front, { appointmentId, ...fee() })).rejects.toThrow(
      'already collected'
    );
    const { items } = await getBill(db, front, collected.billId);
    expect(items.map((item) => item.kind)).toEqual(['consultation']);
    expect((await getVisit(db, front, appointmentId)).bill).toMatchObject({
      id: collected.billId,
      balancePaise: 0,
    });
  });
});

describe('cancelling a visit', () => {
  test('needs a reason and is in the audit log', async () => {
    const { appointmentId } = await book();
    await expect(
      cancelAppointment(db, front, { appointmentId, reason: ' ' })
    ).rejects.toBeInstanceOf(ValidationError);
    await cancelAppointment(db, front, { appointmentId, reason: 'Not coming' });
    expect(await getVisit(db, front, appointmentId)).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Not coming',
    });
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, appointmentId));
    expect(entry).toMatchObject({ action: 'appointment.cancel', userId: front.id });
    await expect(
      cancelAppointment(db, front, { appointmentId, reason: 'Again' })
    ).rejects.toBeInstanceOf(ConflictError);
  });

  test('waits for the owner to cancel the bill', async () => {
    const { appointmentId, billId } = await bookVisit(db, front, {
      ...booking(),
      fee: fee(),
    });
    const reason = 'Not coming';
    const cancel = () => cancelAppointment(db, front, { appointmentId, reason });
    await expect(cancel()).rejects.toThrow('Ask the owner to cancel the bill first');
    await cancelBill(db, owner, { billId: billId!, reason, refundMode: 'cash' });
    await cancel();
    expect((await getVisit(db, front, appointmentId)).status).toBe('cancelled');
  });
});

describe('moving a visit', () => {
  const move = (
    appointmentId: number,
    change: { sittingId?: number; date?: string } = {}
  ) => moveVisit(db, front, { appointmentId, sittingId, date: inDays(7), ...change });

  test('gives the next token there and takes the bill along', async () => {
    await book({ patientId: await newPatient(), date: inDays(7) });
    const old = await bookVisit(db, front, { ...booking(), fee: fee() });
    const moved = await move(old.appointmentId);
    expect(moved).toMatchObject({ tokenNo: 2, movedFrom: istDate() });

    expect(await getVisit(db, front, old.appointmentId)).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Moved to 30 Dec 2026, 10:00 am, token 2',
      bill: null,
    });
    expect(await getVisit(db, front, moved.appointmentId)).toMatchObject({
      status: 'booked',
      visitType: 'new',
      bill: { id: old.billId, paidPaise: 50_000 },
    });
    expect((await getBill(db, front, old.billId!)).tokenNo).toBe(2);
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, old.appointmentId));
    const { billNo } = (await getBill(db, front, old.billId!)).bill;
    expect(entry).toMatchObject({
      action: 'appointment.move',
      userId: front.id,
      detail: { fromDate: '2026-12-23', toDate: '2026-12-30', billNo },
    });

    // The old token is gone, its place is free.
    expect(await sittingOn(istDate())).toMatchObject({ booked: 0, nextToken: 2 });
    await expect(move(old.appointmentId)).rejects.toThrow('already moved or cancelled');
  });

  test('counts once: in the follow-up window and for the doctor', async () => {
    const { appointmentId } = await bookVisit(db, front, { ...booking(), fee: fee() });
    await move(appointmentId);
    expect(await followUpWindows(db, front, { patientId })).toEqual([
      { doctorId, firstDay: '2026-12-30', lastDay: '2027-01-06' },
    ]);
    const report = await doctorWise(db, owner, { from: istDate(), to: istDate() });
    expect(report.doctors.find((row) => row.doctorId === doctorId)).toMatchObject({
      count: 1,
      amountPaise: 50_000,
    });
    const visits = await db.$count(
      appointments,
      and(eq(appointments.patientId, patientId), eq(appointments.status, 'booked'))
    );
    expect(visits).toBe(1);
  });

  test('the bill can still be cancelled, and the fee collected again', async () => {
    const old = await bookVisit(db, front, { ...booking(), fee: fee() });
    const { appointmentId } = await move(old.appointmentId);
    const reason = 'Wrong fee';
    await cancelBill(db, owner, { billId: old.billId!, reason, refundMode: 'cash' });
    expect((await getVisit(db, front, appointmentId)).bill).toBeNull();
    const { billId } = await collectFee(db, front, { appointmentId, ...fee() });
    expect((await getVisit(db, front, appointmentId)).bill!.id).toBe(billId);
  });

  test('is refused once its day is over, so that a used visit is not used twice', async () => {
    const paid = await bookVisit(db, front, { ...booking(), fee: fee() });
    const unpaid = await book({ patientId: await newPatient() });
    // The last minute of the day in India, and the first of the next.
    setClock('2026-12-23T23:59:00+05:30');
    const { visit } = await sittingsToMoveTo(db, front, paid);
    setClock('2026-12-24T00:01:00+05:30');
    const today = await makeSitting(db, { doctorId });
    const toToday = { sittingId: today.id, date: istDate() };
    await expect(move(paid.appointmentId, toToday)).rejects.toThrow(
      'This visit was on 23 Dec 2026, so it cannot be moved. Book a new visit. If the fee was paid, ask the owner for a refund or give a discount with a reason.'
    );
    await expect(move(unpaid.appointmentId, toToday)).rejects.toMatchObject({
      name: 'ConflictError',
      message: 'This visit was on 23 Dec 2026, so it cannot be moved. Book a new visit.',
    });
    expect(await getVisit(db, front, paid.appointmentId)).toEqual(visit);
    const moves = and(
      eq(auditLog.action, 'appointment.move'),
      eq(auditLog.entityId, paid.appointmentId)
    );
    expect(await db.$count(auditLog, moves)).toBe(0);
  });

  test('is refused when full, away, booked there, too far or another doctor', async () => {
    const { appointmentId } = await bookVisit(db, front, { ...booking(), fee: fee() });
    const other = await makeSitting(db, { doctorId: (await makeDoctor(db)).id });
    await expect(move(appointmentId, { sittingId: other.id })).rejects.toThrow(
      'same doctor'
    );
    await expect(move(appointmentId, { date: istDate() })).rejects.toThrow(
      'already booked in this sitting, token 1'
    );
    await expect(move(appointmentId, { date: inDays(35) })).rejects.toBeInstanceOf(
      ValidationError
    );
    await setDoctorAway(db, front, { doctorId, date: inDays(7), isAway: true });
    await expect(move(appointmentId)).rejects.toThrow('The doctor is away');
    for (let i = 0; i < 3; i++) {
      await book({ patientId: await newPatient(), date: inDays(14) });
    }
    await expect(move(appointmentId, { date: inDays(14) })).rejects.toThrow('full');

    const { bill, status } = await getVisit(db, front, appointmentId);
    expect(status).toBe('booked');
    expect(bill).not.toBeNull();
    const { sittings } = await sittingsToMoveTo(db, front, { appointmentId });
    expect(sittings.map(({ date, closed }) => [date, closed])).toEqual([
      [istDate(), 'booked'],
      [inDays(7), 'away'],
      [inDays(14), 'full'],
      [inDays(21), null],
      [inDays(28), null],
    ]);
  });

  test('many at once never share a token or go over the limit', async () => {
    const evening = await makeSitting(db, {
      ...{ doctorId, startTime: '17:00', endTime: '19:00', maxPatients: 10 },
    });
    const ids: number[] = [];
    for (let i = 0; i < 10; i++) {
      const visit = { patientId: await newPatient(), sittingId: evening.id };
      ids.push((await book(visit)).appointmentId);
    }
    // Each one twice, as from a double click.
    const results = await Promise.allSettled([...ids, ...ids].map((id) => move(id)));
    const tokens = results.flatMap((result) =>
      result.status === 'fulfilled' ? result.value.tokenNo : []
    );
    expect(tokens.sort()).toEqual([1, 2, 3]);
    expect(await sittingOn(inDays(7))).toMatchObject({ booked: 3, closed: 'full' });
  });

  test('a fee being collected meanwhile stays with the visit', async () => {
    const { appointmentId } = await book();
    const [collected, moved] = await Promise.allSettled([
      collectFee(db, front, { appointmentId, ...fee() }),
      move(appointmentId),
    ]);
    if (moved.status === 'rejected') throw moved.reason;
    const { bill } = await getVisit(db, front, moved.value.appointmentId);
    // Either it was collected first and moved along, or it was refused.
    expect(bill?.id).toBe(
      collected.status === 'fulfilled' ? collected.value.billId : undefined
    );
  });
});

test('the list of a day has every sitting, its visits and their fees', async () => {
  const paid = await bookVisit(db, front, { ...booking(), fee: fee() });
  const unpaid = await book({ patientId: await newPatient() });
  // A bill without a visit does not belong in it.
  const { id: serviceId } = await makeService(db);
  await createBill(db, front, {
    ...fee(),
    type: 'opd',
    patientId,
    lines: [{ kind: 'service', serviceId, qty: 1 }],
    payments: [],
  });
  await setDoctorAway(db, front, { doctorId, date: istDate(), isAway: true });

  const listed = async (date: string) =>
    (await listOpd(db, front, { date })).find(({ id }) => id === doctorId);
  const day = (await listed(istDate()))!;
  expect(day.isAway).toBe(true);
  expect(day.sittings).toHaveLength(1);
  expect(day.sittings[0]!.visits).toMatchObject([
    { id: paid.appointmentId, tokenNo: 1, bill: { id: paid.billId, paidPaise: 50_000 } },
    { id: unpaid.appointmentId, tokenNo: 2, bill: null },
  ]);
  expect(await listed(inDays(1))).toBeUndefined();

  // A sitting that has stopped still shows the visits booked in it.
  await stopSitting();
  expect((await listed(istDate()))!.sittings).toHaveLength(1);
  expect(await listed(inDays(7))).toBeUndefined();
});

test('a doctor who has left stands in the day only while someone is booked', async () => {
  const { appointmentId } = await book();
  await cancelAppointment(db, front, { appointmentId, reason: 'Went home' });
  const listed = async (visitId?: number) =>
    (await listOpd(db, front, { date: istDate(), visitId })).find(
      ({ id }) => id === doctorId
    );
  // While the doctor sits here, the cancelled visit stays in the list.
  expect((await listed())!.sittings[0]!.visits).toHaveLength(1);

  const left = db.update(doctors).set({ isActive: false });
  await left.where(eq(doctors.id, doctorId));
  expect(await listed()).toBeUndefined();
  // The one that is open on screen does not vanish from under the user.
  expect((await listed(appointmentId))!.sittings).toHaveLength(1);

  const next = await makePatient(db, { createdBy: front.id });
  await db.insert(appointments).values({
    ...{ patientId: next.id, doctorId, sittingId, date: istDate(), tokenNo: 2 },
    ...{ visitType: 'new', status: 'booked', createdBy: front.id },
  });
  expect((await listed())!.sittings[0]!.visits).toHaveLength(2);
});

test('only the front desk and the owner run the OPD', async () => {
  const { appointmentId } = await book();
  for (const role of ['pharmacy', 'lab'] as const) {
    const actor = await makeActor(db, role);
    const attempts = [
      () => openSittings(db, actor),
      () => followUpWindows(db, actor, { patientId }),
      () => listOpd(db, actor, { date: istDate() }),
      () => getVisit(db, actor, appointmentId),
      () => bookAppointment(db, actor, booking()),
      () => bookVisit(db, actor, { ...booking(), fee: null }),
      () => collectFee(db, actor, { appointmentId, ...fee() }),
      () => sittingsToMoveTo(db, actor, { appointmentId }),
      () => moveVisit(db, actor, { appointmentId, sittingId, date: inDays(7) }),
      () => cancelAppointment(db, actor, { appointmentId, reason: 'x' }),
      () => setDoctorAway(db, actor, { doctorId, date: istDate(), isAway: true }),
    ];
    for (const attempt of attempts) {
      await expect(attempt()).rejects.toBeInstanceOf(ForbiddenError);
    }
  }
  expect(await db.$count(appointments, eq(appointments.patientId, patientId))).toBe(1);
});
