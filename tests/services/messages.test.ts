import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { appointments, auditLog, patients } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ForbiddenError, NotFoundError } from '@/domain/errors';
import { getVisit, markReviewAsked } from '@/services/appointments';
import { createPatient, markWelcomed, mayWelcome } from '@/services/patients';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAppointment,
  makeDoctor,
  makePatient,
  makeSitting,
  updateSettings,
} from '../helpers/fixtures';

const LINK = 'https://example.com/review';
const PHONE = '9811111111';
const DAY_MS = 86_400_000;
const inDays = (days: number) => istDate(new Date(Date.now() + days * DAY_MS));

let testDb: TestDb;
let db: Db;
let front: Actor;
let lab: Actor;
let doctor: Actor;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  front = await makeActor(db, 'front_desk');
  lab = await makeActor(db, 'lab');
  doctor = await makeActor(db, 'doctor');
});
afterAll(() => testDb.close());
beforeEach(() =>
  updateSettings(db, {
    ...{ clinicName: 'Test Clinic', phone: '020 5550 0100', reviewUrl: LINK },
    ...{ welcomeMessage: null, reviewMessage: null },
  })
);

const read = (url: string) => {
  const { origin, pathname, searchParams } = new URL(url);
  return { to: origin + pathname, text: searchParams.get('text') };
};
const loggedOn = async (entity: string, entityId: number) =>
  db
    .select({ userId: auditLog.userId, action: auditLog.action, detail: auditLog.detail })
    .from(auditLog)
    .where(and(eq(auditLog.entity, entity), eq(auditLog.entityId, entityId)))
    .orderBy(asc(auditLog.id));

describe('the welcome message', () => {
  const welcomedAt = async (id: number) =>
    (await db.select().from(patients).where(eq(patients.id, id)))[0]!.welcomedAt;

  test('goes to the phone of the patient, with the clinic and the patient ID', async () => {
    const patient = await createPatient(db, lab, {
      ...{ name: 'Asha {clinic} & Rao', sex: 'female', phone: PHONE },
      birth: { years: 34 },
    });
    expect(patient.welcomedAt).toBeNull();
    const { whatsappUrl } = await markWelcomed(db, lab, patient.id);
    expect(read(whatsappUrl)).toEqual({
      to: 'https://wa.me/919811111111',
      text: `Welcome to Test Clinic, Asha {clinic} & Rao. Your patient ID is ${patient.uhid}. Please give it at every visit. Phone: 020 5550 0100`,
    });
    const first = await welcomedAt(patient.id);
    expect(first).toBeInstanceOf(Date);

    // WhatsApp did not open: once more, and the first time stays.
    expect(await markWelcomed(db, front, patient.id)).toEqual({ whatsappUrl });
    expect(await welcomedAt(patient.id)).toEqual(first);
    const entry = { action: 'patient.welcome', detail: {} };
    expect(await loggedOn('patient', patient.id)).toEqual([
      { action: 'patient.create', detail: {}, userId: lab.id },
      { ...entry, userId: lab.id },
      { ...entry, userId: front.id },
    ]);
  });

  test('without a phone number of the clinic ends before it', async () => {
    await updateSettings(db, { phone: '' });
    const { id, uhid, name } = await makePatient(db, {
      ...{ createdBy: front.id, phone: PHONE },
    });
    expect(read((await markWelcomed(db, front, id)).whatsappUrl).text).toBe(
      `Welcome to Test Clinic, ${name}. Your patient ID is ${uhid}. Please give it at every visit.`
    );
  });

  test("is the owner's own text when there is one", async () => {
    await updateSettings(db, { welcomeMessage: 'Namaste {name}\n{patient_id} {clinic}' });
    const { id, uhid, name } = await makePatient(db, {
      ...{ createdBy: front.id, phone: PHONE },
    });
    expect(read((await markWelcomed(db, front, id)).whatsappUrl).text).toBe(
      `Namaste ${name}\n${uhid} Test Clinic`
    );
  });

  test('needs a phone number, a patient and someone who registers patients', async () => {
    const patient = await makePatient(db, { createdBy: front.id });
    await expect(markWelcomed(db, front, patient.id)).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'This patient has no phone number.',
    });
    await expect(markWelcomed(db, front, 0)).rejects.toThrow(NotFoundError);
    await expect(markWelcomed(db, doctor, patient.id)).rejects.toThrow(ForbiddenError);
    expect(await welcomedAt(patient.id)).toBeNull();
    expect(await loggedOn('patient', patient.id)).toEqual([]);
  });

  test('is offered once, for a week, and only with a phone number', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
    const patient = { phone: PHONE, welcomedAt: null, createdAt: daysAgo(0) };
    expect(mayWelcome(front, patient)).toBe(true);
    expect(mayWelcome(lab, { ...patient, createdAt: daysAgo(6.9) })).toBe(true);
    expect(mayWelcome(front, { ...patient, createdAt: daysAgo(7.1) })).toBe(false);
    expect(mayWelcome(front, { ...patient, phone: null })).toBe(false);
    expect(mayWelcome(front, { ...patient, welcomedAt: daysAgo(0) })).toBe(false);
    expect(mayWelcome(doctor, patient)).toBe(false);
  });
});

test('a patient ID is never given again, whatever is deleted', async () => {
  const register = () =>
    createPatient(db, front, { name: 'Usha', sex: 'female', birth: { years: 50 } });
  const numberOf = ({ uhid }: { uhid: string }) => Number(uhid.split('-')[1]);
  await register();
  const last = await register();
  await db.delete(patients).where(eq(patients.id, last.id));
  expect(numberOf(await register())).toBe(numberOf(last) + 1);
});

describe('the review request', () => {
  let sitting: { doctorId: number; sittingId: number };
  beforeAll(async () => {
    const doctorId = (await makeDoctor(db)).id;
    sitting = { doctorId, sittingId: (await makeSitting(db, { doctorId })).id };
  });
  const visitOf = async (
    change: Partial<typeof appointments.$inferInsert> = {},
    phone: string | null = PHONE
  ) => {
    const createdBy = front.id;
    const patient = await makePatient(db, { createdBy, phone, name: 'Asha Rao' });
    const visit = { ...sitting, createdBy, patientId: patient.id, ...change };
    return (await makeAppointment(db, visit)).id;
  };

  test('goes to the patient with the saved link, and says when', async () => {
    const id = await visitOf();
    expect(await getVisit(db, front, id)).toMatchObject({
      ...{ canAskReview: true, reviewAskedAt: null },
    });
    const { whatsappUrl } = await markReviewAsked(db, front, id);
    expect(read(whatsappUrl)).toEqual({
      to: 'https://wa.me/919811111111',
      text: `Thank you for visiting Test Clinic, Asha Rao. If you were happy with your visit, a short Google review helps us: ${LINK}`,
    });
    const { reviewAskedAt } = await getVisit(db, front, id);
    expect(Date.now() - reviewAskedAt!.getTime()).toBeLessThan(60_000);
    expect(await loggedOn('appointment', id)).toEqual([
      { userId: front.id, action: 'appointment.review_ask', detail: {} },
    ]);
  });

  test("the owner's text can also name the patient ID and the phone", async () => {
    await updateSettings(db, { reviewMessage: '{link} {patient_id} {phone}' });
    const id = await visitOf({ date: inDays(-1) });
    const { patient } = await getVisit(db, front, id);
    expect(read((await markReviewAsked(db, front, id)).whatsappUrl).text).toBe(
      `${LINK} ${patient.uhid} 020 5550 0100`
    );
  });

  test.each([
    ['a cancelled visit', 'This visit is cancelled.', { status: 'cancelled' }, PHONE],
    ['a visit to come', 'This visit is still to come.', { date: inDays(1) }, PHONE],
    ['no phone number', 'This patient has no phone number.', {}, null],
  ] as const)('is refused for %s', async (_, message, change, phone) => {
    const id = await visitOf(change, phone);
    expect(await getVisit(db, front, id)).toMatchObject({ canAskReview: false });
    await expect(markReviewAsked(db, front, id)).rejects.toThrow(message);
    expect((await getVisit(db, front, id)).reviewAskedAt).toBeNull();
    expect(await loggedOn('appointment', id)).toEqual([]);
  });

  test('is refused without a saved link', async () => {
    await updateSettings(db, { reviewUrl: null });
    const id = await visitOf();
    expect(await getVisit(db, front, id)).toMatchObject({ canAskReview: false });
    await expect(markReviewAsked(db, front, id)).rejects.toThrow(
      'Add the Google review link in Settings, Clinic details.'
    );
    expect((await getVisit(db, front, id)).reviewAskedAt).toBeNull();
  });

  test('is for whoever books visits', async () => {
    const id = await visitOf();
    for (const actor of [lab, doctor]) {
      await expect(markReviewAsked(db, actor, id)).rejects.toThrow(ForbiddenError);
    }
    await expect(markReviewAsked(db, front, 0)).rejects.toThrow(NotFoundError);
  });
});
