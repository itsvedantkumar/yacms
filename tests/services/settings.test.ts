import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { saveClinic } from '@/app/(app)/settings/clinic/actions';
import {
  addPayoutHead,
  changePayoutHead,
  changePayoutHeadActive,
} from '@/app/(app)/settings/payout-heads/actions';
import type { Actor, Role } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { appointments, auditLog, clinicSettings } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ForbiddenError, NotFoundError } from '@/domain/errors';
import { DEFAULT_REVIEW, DEFAULT_WELCOME } from '@/domain/messages';
import { openSittings } from '@/services/appointments';
import { createBill, getBill } from '@/services/bills';
import {
  createService,
  listServices,
  setServiceActive,
  updateService,
} from '@/services/catalog';
import {
  addSittings,
  createDoctor,
  getDoctor,
  listDoctors,
  listDoctorsWithSittings,
  removeSitting,
  setDoctorActive,
  updateDoctor,
  updateSitting,
} from '@/services/doctors';
import { listPayoutHeads } from '@/services/payouts';
import {
  type ClinicDetails,
  getMessageSettings,
  getSettings,
  setStaffBilling,
  updateSettings,
} from '@/services/settings';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAppointment,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makeSitting,
} from '../helpers/fixtures';

const request = vi.hoisted(() => ({
  db: undefined as unknown,
  actor: undefined as unknown,
}));
vi.mock('@/db/client', () => ({ getDb: async () => request.db }));
vi.mock('@/auth/session', () => ({ requireUser: async () => request.actor }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));

/** A valid number published as an example. */
const GSTIN = '27AAPFU0939F1ZV';
const MONDAY = 1;
const TUESDAY = 2;
const HOURS = { startTime: '10:00', endTime: '13:00', maxPatients: 20 };
const DOCTOR = {
  name: 'Dr New',
  speciality: 'ENT',
  qualification: null,
  registrationNo: null,
  newFeePaise: 60_000,
  followUpFeePaise: 0,
  followUpDays: 7,
  shareBp: 6250,
};
const CLINIC: ClinicDetails = {
  clinicName: 'Test Clinic',
  address: '',
  phone: '',
  clinicGstin: null,
  registrationNo: null,
  pharmacyName: 'Test Pharmacy',
  pharmacyGstin: null,
  drugLicenceNo: null,
  uhidPrefix: 'TST',
  receiptFooter: '',
  ipdMedicinesExempt: true,
  reviewUrl: null,
  welcomeMessage: null,
  reviewMessage: null,
  summaryDiagnosisText: null,
  summaryTreatmentText: null,
  summaryFollowUpText: null,
};
const TEXTS = {
  reviewUrl: 'https://example.com/review',
  welcomeMessage: 'Hello {name}',
  reviewMessage: 'Tell others: {link}',
  summaryDiagnosisText: 'Diagnosed with',
  summaryTreatmentText: 'Treated with',
  summaryFollowUpText: 'Come back in a week',
};

let testDb: TestDb;
let db: Db;
let owner: Actor;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  Object.assign(request, { db, actor: owner });
});
afterAll(() => testDb.close());
afterEach(() => vi.unstubAllEnvs());

async function lastAudit() {
  const rows = await db.select().from(auditLog).orderBy(auditLog.id);
  const { userId, action, entityId, detail } = rows.at(-1)!;
  return { userId, action, entityId, detail };
}

async function newDoctorWithSitting() {
  const doctorId = await createDoctor(db, owner, DOCTOR);
  await addSittings(db, owner, { ...HOURS, doctorId, weekdays: [MONDAY] });
  const { sittings } = await getDoctor(db, owner, doctorId);
  return { doctorId, sitting: sittings[0]! };
}

async function book(doctorId: number, sittingId: number, date: string) {
  const patient = await makePatient(db, { createdBy: owner.id });
  return makeAppointment(db, {
    doctorId,
    sittingId,
    date,
    patientId: patient.id,
    createdBy: owner.id,
  });
}

test('a setting change is saved and logged by field name only', async () => {
  await updateSettings(db, owner, { ...CLINIC, address: '1 Test Road' });
  expect(await getSettings(db, owner)).toMatchObject({ address: '1 Test Road' });
  expect(await lastAudit()).toEqual({
    userId: owner.id,
    action: 'settings.update',
    entityId: 1,
    detail: { changed: ['address'] },
  });

  const before = await db.$count(auditLog);
  await updateSettings(db, owner, { ...CLINIC, address: '1 Test Road' });
  expect(await db.$count(auditLog)).toBe(before);
});

test.each(['27AAPFU0939F1Z', '27AAPFU0939F1ZW', '27AAPFU0993F1ZV', 'ABCDEFGHIJKLMNO'])(
  'the GST number %s is refused',
  async (gstin) => {
    for (const field of ['clinicGstin', 'pharmacyGstin'] as const) {
      const saving = updateSettings(db, owner, { ...CLINIC, [field]: gstin });
      await expect(saving).rejects.toMatchObject({ name: 'ValidationError', field });
    }
  }
);

test('the ID prefix is 2 to 5 letters and is stored in capitals', async () => {
  for (const uhidPrefix of ['A', 'ABCDEF', 'AB1', 'A-B', '']) {
    const saving = updateSettings(db, owner, { ...CLINIC, uhidPrefix });
    await expect(saving).rejects.toMatchObject({ field: 'uhidPrefix' });
  }
  await updateSettings(db, owner, { ...CLINIC, uhidPrefix: 'tst' });
  expect(await getSettings(db, owner)).toMatchObject({ uhidPrefix: 'TST' });
});

const isStaffBilling = async () =>
  (await db.select().from(clinicSettings))[0]!.staffBilling;

test('only the owner decides whether the staff make bills, and it is logged', async () => {
  for (const staffBilling of [false, true]) {
    await setStaffBilling(db, owner, staffBilling);
    expect(await isStaffBilling()).toBe(staffBilling);
    expect(await lastAudit()).toEqual({
      ...{ userId: owner.id, action: 'settings.staff_billing', entityId: 1 },
      detail: { staffBilling },
    });
  }
  const logged = await db.$count(auditLog);
  await setStaffBilling(db, owner, true);

  for (const role of ['front_desk', 'pharmacy', 'lab', 'doctor'] as const) {
    const actor = await makeActor(db, role);
    await expect(setStaffBilling(db, actor, false)).rejects.toThrow(ForbiddenError);
  }
  vi.stubEnv('DEMO_PUBLIC', '1');
  await expect(setStaffBilling(db, owner, false)).rejects.toThrow(
    'This is switched off in the public demo.'
  );
  expect(await isStaffBilling()).toBe(true);
  expect(await db.$count(auditLog)).toBe(logged);
});

test('details read before billing was locked do not unlock it when they are saved', async () => {
  const details = await getSettings(db, owner);
  await setStaffBilling(db, owner, false);
  await updateSettings(db, owner, { ...details, address: '2 Test Road' });
  expect(await isStaffBilling()).toBe(false);
  expect(await lastAudit()).toMatchObject({ detail: { changed: ['address'] } });
  await setStaffBilling(db, owner, true);
});

test('the texts for patients are trimmed, and null when empty or built in', async () => {
  const padded = Object.entries(TEXTS).map(([name, text]) => [name, `  ${text}\n`]);
  await updateSettings(db, owner, { ...CLINIC, ...Object.fromEntries(padded) });
  expect(await getSettings(db, owner)).toEqual({ ...CLINIC, ...TEXTS });
  expect(await getMessageSettings(db)).toEqual({
    ...{ clinicName: 'Test Clinic', phone: '' },
    ...{ reviewUrl: 'https://example.com/review', welcomeMessage: 'Hello {name}' },
    reviewMessage: 'Tell others: {link}',
  });

  const empty = Object.fromEntries(Object.keys(TEXTS).map((name) => [name, ' ']));
  const builtIn = {
    welcomeMessage: ` ${DEFAULT_WELCOME} `,
    reviewMessage: `${DEFAULT_REVIEW}\n`,
  };
  for (const typed of [empty, { ...empty, ...builtIn }]) {
    await updateSettings(db, owner, { ...CLINIC, ...TEXTS });
    await updateSettings(db, owner, { ...CLINIC, ...typed });
    expect(await getSettings(db, owner)).toEqual(CLINIC);
  }
  expect(await getMessageSettings(db)).toMatchObject({
    ...{ reviewUrl: null, reviewMessage: DEFAULT_REVIEW },
    // The clinic has no phone number to give.
    welcomeMessage: DEFAULT_WELCOME.replace(' Phone: {phone}', ''),
  });
  await updateSettings(db, owner, { ...CLINIC, phone: '020 5550 0100' });
  expect(await getMessageSettings(db)).toMatchObject({ welcomeMessage: DEFAULT_WELCOME });
});

test('a text that gives the phone number of the clinic needs one', async () => {
  const withPhone = { phone: '020 5550 0100', welcomeMessage: 'Hello, call {phone}' };
  await updateSettings(db, owner, { ...CLINIC, ...withPhone });
  for (const field of ['welcomeMessage', 'reviewMessage'] as const) {
    const texts = { [field]: 'Call {phone} {link}' };
    const saving = updateSettings(db, owner, { ...CLINIC, ...texts });
    await expect(saving).rejects.toMatchObject({
      field,
      message:
        'Enter the phone number of the clinic above, or take {phone} out of this text.',
    });
  }
  expect(await getSettings(db, owner)).toMatchObject(withPhone);
  await updateSettings(db, owner, CLINIC);
});

test('texts of the greatest length are saved', async () => {
  const longest = {
    reviewUrl: `https://${'x'.repeat(292)}`,
    welcomeMessage: 'x'.repeat(600),
    reviewMessage: `{link}${'x'.repeat(594)}`,
    summaryDiagnosisText: 'x'.repeat(4000),
    summaryTreatmentText: 'x'.repeat(4000),
    summaryFollowUpText: 'x'.repeat(4000),
  };
  await updateSettings(db, owner, { ...CLINIC, ...longest });
  expect(await getSettings(db, owner)).toMatchObject(longest);
});

const BAD_LINK = 'Enter a link that starts with https://';
test.each<[keyof typeof TEXTS, string, string]>([
  ['reviewUrl', BAD_LINK, 'http://example.com/review'],
  ['reviewUrl', BAD_LINK, 'javascript:alert(1)//https://example.com'],
  ['reviewUrl', BAD_LINK, 'https://example.com/a review'],
  ['reviewUrl', BAD_LINK, `https://${'x'.repeat(293)}`],
  ['reviewMessage', 'Put {link} where the review link goes.', 'Please review us'],
  ['reviewMessage', 'Use at most 600 characters.', `{link}${'x'.repeat(595)}`],
  ['welcomeMessage', 'Use at most 600 characters.', 'x'.repeat(601)],
  ['summaryDiagnosisText', 'Use at most 4000 characters.', 'x'.repeat(4001)],
  ['summaryTreatmentText', 'Use at most 4000 characters.', 'x'.repeat(4001)],
  ['summaryFollowUpText', 'Use at most 4000 characters.', 'x'.repeat(4001)],
])('a wrong %s is refused: %s', async (field, message, text) => {
  const saving = updateSettings(db, owner, { ...CLINIC, [field]: text });
  await expect(saving).rejects.toMatchObject({ name: 'ValidationError', field, message });
});

/** What the browser sends for the form: every line of a large box ends in two characters. */
function formOf(change: Partial<Record<keyof ClinicDetails, string>> = {}): FormData {
  const form = new FormData();
  const boxes = {
    ...{ clinicName: 'Test Clinic', address: '', phone: '', uhidPrefix: 'TST' },
    ...{ registrationNo: '', clinicGstin: '', receiptFooter: '' },
    ...{ pharmacyName: 'Test Pharmacy', drugLicenceNo: '', pharmacyGstin: '' },
    ...{ ipdMedicinesExempt: 'on', ...TEXTS, ...change },
  };
  for (const [name, value] of Object.entries(boxes)) {
    form.set(name, value.replaceAll('\n', '\r\n'));
  }
  return form;
}

test('the texts are saved with the form, and stay when it is saved again', async () => {
  const welcomeMessage = 'Hello {name}\nYour patient ID is {patient_id}';
  expect(await saveClinic({ ok: false }, formOf({ welcomeMessage }))).toEqual({
    ok: true,
  });
  const saved = { ...CLINIC, ...TEXTS, welcomeMessage };
  expect(await getSettings(db, owner)).toEqual(saved);

  const again = formOf({ welcomeMessage, address: '3 Test Road' });
  expect(await saveClinic({ ok: false }, again)).toEqual({ ok: true });
  expect(await getSettings(db, owner)).toEqual({ ...saved, address: '3 Test Road' });
  expect(await lastAudit()).toMatchObject({ detail: { changed: ['address'] } });
});

test('what the form cannot save is said at its box, and nothing is saved', async () => {
  await updateSettings(db, owner, CLINIC);
  for (const [field, typed, message] of [
    ['reviewUrl', 'www.example.com', 'Enter a link that starts with https://'],
    ['reviewMessage', 'Thank you', 'Put {link} where the review link goes.'],
    ['welcomeMessage', 'x'.repeat(601), 'Use at most 600 characters.'],
    ['summaryFollowUpText', 'x'.repeat(4001), 'Use at most 4000 characters.'],
  ] as const) {
    const answer = await saveClinic({ ok: false }, formOf({ [field]: typed }));
    expect(answer).toMatchObject({ ok: false, fieldErrors: { [field]: message } });
  }
  expect(await getSettings(db, owner)).toEqual(CLINIC);
});

test('with a pharmacy GST number the next pharmacy bill is a tax invoice', async () => {
  const pharmacist = await makeActor(db, 'pharmacy');
  const patient = await makePatient(db, { createdBy: owner.id });
  const medicine = await makeMedicine(db, { gstRateBp: 500 });
  await makeBatch(db, {
    medicineId: medicine.id,
    createdBy: owner.id,
    packSize: 1,
    packMrpPaise: 10_500,
  });
  const sell = async () => {
    const { billId } = await createBill(db, pharmacist, {
      requestId: randomUUID(),
      type: 'pharmacy',
      patientId: patient.id,
      lines: [{ kind: 'medicine', medicineId: medicine.id, qty: 1 }],
      discountPaise: 0,
      payments: [],
    });
    return getBill(db, owner, billId);
  };
  expect((await sell()).bill).toMatchObject({ docTitle: 'Cash Memo', taxPaise: 0 });

  // Typed the way it is often written.
  await updateSettings(db, owner, {
    ...CLINIC,
    pharmacyGstin: GSTIN.toLowerCase().replace(/^(..)/, '$1 '),
  });
  const { bill, items } = await sell();
  expect(bill).toMatchObject({
    docTitle: 'Tax Invoice',
    sellerGstin: GSTIN,
    taxablePaise: 10_000,
    taxPaise: 500,
    totalPaise: 10_500,
  });
  expect(items[0]).toMatchObject({ gstRateBp: 500, taxPaise: 500 });
  await updateSettings(db, owner, CLINIC);
});

test('a new doctor gets the same sitting on several weekdays at once', async () => {
  const doctorId = await createDoctor(db, owner, DOCTOR);
  expect(await lastAudit()).toMatchObject({
    action: 'doctor.create',
    entityId: doctorId,
    detail: { newFeePaise: 60_000, shareBp: 6250 },
  });
  await addSittings(db, owner, { ...HOURS, doctorId, weekdays: [0, 5, 1] });

  const doctor = await getDoctor(db, owner, doctorId);
  expect(doctor).toMatchObject(DOCTOR);
  // A week starts on Monday.
  expect(doctor.sittings.map(({ weekday }) => weekday)).toEqual([1, 5, 0]);
  const inList = (await listDoctorsWithSittings(db, owner)).find(
    ({ id }) => id === doctorId
  );
  expect(inList!.sittings).toHaveLength(3);
});

test('a new sitting can be booked until it is removed or the doctor leaves', async () => {
  const front = await makeActor(db, 'front_desk');
  const { doctorId, sitting } = await newDoctorWithSitting();
  const open = async () => {
    const { doctors } = await openSittings(db, front);
    const doctor = doctors.find(({ id }) => id === doctorId);
    return doctor?.sittings.filter(({ closed }) => closed === null) ?? [];
  };
  expect(await open()).toContainEqual(expect.objectContaining({ id: sitting.id }));

  await setDoctorActive(db, owner, { doctorId, isActive: false });
  expect(await open()).toEqual([]);
  await setDoctorActive(db, owner, { doctorId, isActive: true });
  expect(await open()).not.toEqual([]);
  await removeSitting(db, owner, { sittingId: sitting.id });
  expect(await open()).toEqual([]);
});

test('a sitting that ends before it starts is refused', async () => {
  const { doctorId, sitting } = await newDoctorWithSitting();
  const backwards = { ...HOURS, startTime: '13:00', endTime: '10:00' };
  const adding = addSittings(db, owner, { ...backwards, doctorId, weekdays: [TUESDAY] });
  await expect(adding).rejects.toMatchObject({ field: 'endTime' });
  const changing = updateSitting(db, owner, { ...backwards, sittingId: sitting.id });
  await expect(changing).rejects.toMatchObject({ field: 'endTime' });
});

test('sittings of one doctor on one weekday may touch but not overlap', async () => {
  const { doctorId, sitting } = await newDoctorWithSitting();
  const add = (startTime: string, endTime: string, weekdays = [MONDAY]) =>
    addSittings(db, owner, { doctorId, weekdays, startTime, endTime, maxPatients: 5 });

  for (const [start, end] of [
    ['12:59', '15:00'],
    ['09:00', '10:01'],
    ['11:00', '12:00'],
    ['09:00', '14:00'],
  ] as const) {
    await expect(add(start, end)).rejects.toThrow('overlaps the Monday sitting');
  }
  // One bad day saves none of them.
  await expect(add('12:00', '14:00', [TUESDAY, MONDAY])).rejects.toThrow('Monday');
  expect((await getDoctor(db, owner, doctorId)).sittings).toHaveLength(1);

  await add('13:00', '15:00');
  const longer = { ...HOURS, sittingId: sitting.id, endTime: '13:30' };
  await expect(updateSitting(db, owner, longer)).rejects.toThrow('overlaps');

  // Another doctor has nothing to do with it, and a removed sitting makes room.
  const other = await makeDoctor(db);
  await addSittings(db, owner, { ...HOURS, doctorId: other.id, weekdays: [MONDAY] });
  await removeSitting(db, owner, { sittingId: sitting.id });
  await add('09:00', '13:00');
});

test('the same sitting sent twice at once is added once', async () => {
  const doctorId = await createDoctor(db, owner, DOCTOR);
  const add = () => addSittings(db, owner, { ...HOURS, doctorId, weekdays: [MONDAY] });
  const results = await Promise.allSettled([add(), add(), add()]);
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  expect((await getDoctor(db, owner, doctorId)).sittings).toHaveLength(1);
});

test('changing or removing a sitting keeps the visits already booked', async () => {
  const doctor = await makeDoctor(db);
  const sitting = await makeSitting(db, { doctorId: doctor.id });
  const booked = [
    await book(doctor.id, sitting.id, istDate()),
    await book(doctor.id, sitting.id, '2099-01-01'),
  ];
  await book(doctor.id, sitting.id, '2020-01-01');
  const bookings = () =>
    db
      .select()
      .from(appointments)
      .where(eq(appointments.sittingId, sitting.id))
      .orderBy(appointments.id);
  const before = await bookings();
  const [seen] = (await getDoctor(db, owner, doctor.id)).sittings;
  expect(seen).toMatchObject({ id: sitting.id, upcomingVisits: booked.length });

  const evening = { startTime: '17:00', endTime: '19:00', maxPatients: 1 };
  await updateSitting(db, owner, { ...evening, sittingId: sitting.id });
  expect(await lastAudit()).toMatchObject({
    action: 'sitting.update',
    entityId: sitting.id,
  });
  await removeSitting(db, owner, { sittingId: sitting.id });
  expect(await lastAudit()).toMatchObject({
    action: 'sitting.remove',
    entityId: sitting.id,
  });
  expect(await bookings()).toEqual(before);
  expect((await getDoctor(db, owner, doctor.id)).sittings).toEqual([]);
  await expect(
    updateSitting(db, owner, { ...evening, sittingId: sitting.id })
  ).rejects.toThrow(NotFoundError);
});

test('desks see the doctors who still come, without their share', async () => {
  const doctorId = await createDoctor(db, owner, DOCTOR);
  await updateDoctor(db, owner, { ...DOCTOR, doctorId, newFeePaise: 70_000 });
  for (const role of ['front_desk', 'pharmacy', 'lab'] as const) {
    const actor = await makeActor(db, role);
    const seen = (await listDoctors(db, actor)).find(({ id }) => id === doctorId);
    expect(seen).toMatchObject({ name: 'Dr New', newFeePaise: 70_000 });
    expect(seen).not.toHaveProperty('shareBp');
  }

  await setDoctorActive(db, owner, { doctorId, isActive: false });
  expect(await lastAudit()).toMatchObject({ action: 'doctor.deactivate' });
  const ids = async (activeOnly: boolean) =>
    (await listDoctors(db, owner, { activeOnly })).map(({ id }) => id);
  expect(await ids(true)).not.toContain(doctorId);
  expect(await ids(false)).toContain(doctorId);
});

test('a price list takes new items, new prices and items taken off', async () => {
  const id = await createService(db, owner, {
    dept: 'ipd',
    name: 'Room, one day',
    pricePaise: 150_000,
    gstRateBp: 500,
    isDoctorFee: false,
  });
  await expect(
    createService(db, owner, { dept: 'ipd', name: 'ROOM, one day', pricePaise: 100 })
  ).rejects.toMatchObject({ field: 'name' });
  await createService(db, owner, { dept: 'opd', name: 'Room, one day', pricePaise: 100 });

  // What the form does not show, such as the tax rate, stays as it is.
  await updateService(db, owner, {
    serviceId: id,
    name: 'Room, one day',
    pricePaise: 160_000,
  });
  expect(await lastAudit()).toMatchObject({
    action: 'service.update',
    entityId: id,
    detail: { pricePaise: 160_000 },
  });
  const front = await makeActor(db, 'front_desk');
  expect(await listServices(db, front, 'ipd')).toMatchObject([
    { id, pricePaise: 160_000, gstRateBp: 500 },
  ]);

  await setServiceActive(db, owner, { serviceId: id, isActive: false });
  expect(await listServices(db, front, 'ipd', { activeOnly: true })).toEqual([]);
  expect(await listServices(db, front, 'ipd')).toHaveLength(1);
});

test('the name of another item on the list cannot be taken over', async () => {
  const add = (name: string) =>
    createService(db, owner, { dept: 'lab', name, pricePaise: 100 });
  await add('Blood sugar');
  const serviceId = await add('Urine routine');
  const renaming = updateService(db, owner, {
    serviceId,
    name: 'blood sugar',
    pricePaise: 100,
  });
  await expect(renaming).rejects.toMatchObject({ field: 'name' });
});

/** What the browser sends: a box that is not ticked is left out. */
function headForm(name: string, picksDoctor: boolean, headId?: number): FormData {
  const form = new FormData();
  form.set('name', name);
  if (picksDoctor) form.set('picksDoctor', 'on');
  if (headId !== undefined) form.set('headId', String(headId));
  return form;
}

const findHead = async (name: string) =>
  (await listPayoutHeads(db, owner)).find((head) => head.name === name);

test('a payout head is added, changed, removed and put back from its forms', async () => {
  const none = { ok: false };
  const added = await addPayoutHead(none, headForm('  Implant ', true));
  expect(added).toEqual({ ok: true, data: { name: 'Implant' } });
  const { id: headId, ...implant } = (await findHead('Implant'))!;
  expect(implant).toEqual({ name: 'Implant', picksDoctor: true, isActive: true });
  const logged = { userId: owner.id, entityId: headId };
  expect(await lastAudit()).toMatchObject({ ...logged, action: 'payout_head.create' });

  const changed = await changePayoutHead(none, headForm('Implants', false, headId));
  expect(changed).toEqual({ ok: true });
  expect(await findHead('Implants')).toMatchObject({ id: headId, picksDoctor: false });
  expect(await lastAudit()).toMatchObject({ ...logged, action: 'payout_head.update' });

  const isOnList = { ok: false, fieldErrors: { name: 'This is already on the list.' } };
  expect(await addPayoutHead(none, headForm('IMPLANTS', false))).toMatchObject(isOnList);

  await changePayoutHeadActive(none, { headId, isActive: false });
  expect(await findHead('Implants')).toMatchObject({ isActive: false });
  expect(await lastAudit()).toMatchObject({
    ...logged,
    action: 'payout_head.deactivate',
  });
  expect(await addPayoutHead(none, headForm('implants', false))).toMatchObject({
    fieldErrors: { name: 'This was removed. Put it back instead.' },
  });

  await changePayoutHeadActive(none, { headId, isActive: true });
  expect(await findHead('Implants')).toMatchObject({ isActive: true });
  expect(await lastAudit()).toMatchObject({ ...logged, action: 'payout_head.activate' });
});

test('a payout head needs a name of at most 40 characters', async () => {
  const before = await listPayoutHeads(db, owner);
  const headId = before[0]!.id;
  for (const [name, message] of [
    ['  ', 'Enter the name.'],
    ['x'.repeat(41), 'Use at most 40 characters.'],
  ] as const) {
    const refused = { ok: false, fieldErrors: { name: message } };
    const adding = await addPayoutHead({ ok: false }, headForm(name, false));
    expect(adding).toMatchObject(refused);
    const changing = await changePayoutHead({ ok: false }, headForm(name, false, headId));
    expect(changing).toMatchObject(refused);
  }
  expect(await listPayoutHeads(db, owner)).toEqual(before);
  const longest = 'x'.repeat(40);
  expect(await addPayoutHead({ ok: false }, headForm(longest, false))).toMatchObject({
    ok: true,
  });
});

test('the forms of the payout heads are refused to everyone but the owner', async () => {
  const before = await listPayoutHeads(db, owner);
  const headId = before[0]!.id;
  const { message } = new ForbiddenError();
  try {
    for (const role of ['front_desk', 'pharmacy', 'lab', 'doctor'] as const) {
      request.actor = await makeActor(db, role);
      for (const answer of [
        await addPayoutHead({ ok: false }, headForm('Mine', false)),
        await changePayoutHead({ ok: false }, headForm('Mine', false, headId)),
        await changePayoutHeadActive({ ok: false }, { headId, isActive: false }),
      ]) {
        expect(answer).toEqual({ ok: false, message });
      }
    }
  } finally {
    request.actor = owner;
  }
  expect(await listPayoutHeads(db, owner)).toEqual(before);
});

test('missing records are reported as not found', async () => {
  const id = 2_000_000_000;
  await expect(getDoctor(db, owner, id)).rejects.toThrow(NotFoundError);
  await expect(updateDoctor(db, owner, { ...DOCTOR, doctorId: id })).rejects.toThrow(
    NotFoundError
  );
  await expect(
    addSittings(db, owner, { ...HOURS, doctorId: id, weekdays: [MONDAY] })
  ).rejects.toThrow(NotFoundError);
  await expect(removeSitting(db, owner, { sittingId: id })).rejects.toThrow(
    NotFoundError
  );
  await expect(
    updateService(db, owner, { serviceId: id, name: 'X', pricePaise: 100 })
  ).rejects.toThrow(NotFoundError);
});

test.each<Role>(['front_desk', 'pharmacy', 'lab'])(
  'the %s role may not change any setting',
  async (role) => {
    const actor = await makeActor(db, role);
    const calls = [
      getSettings(db, actor),
      updateSettings(db, actor, CLINIC),
      setStaffBilling(db, actor, false),
      getDoctor(db, actor, 1),
      listDoctorsWithSittings(db, actor),
      createDoctor(db, actor, DOCTOR),
      updateDoctor(db, actor, { ...DOCTOR, doctorId: 1 }),
      setDoctorActive(db, actor, { doctorId: 1, isActive: false }),
      addSittings(db, actor, { ...HOURS, doctorId: 1, weekdays: [MONDAY] }),
      updateSitting(db, actor, { ...HOURS, sittingId: 1 }),
      removeSitting(db, actor, { sittingId: 1 }),
      createService(db, actor, { dept: 'opd', name: 'X', pricePaise: 100 }),
      updateService(db, actor, { serviceId: 1, name: 'X', pricePaise: 100 }),
      setServiceActive(db, actor, { serviceId: 1, isActive: false }),
    ];
    for (const result of await Promise.allSettled(calls)) {
      expect(result).toMatchObject({ reason: expect.any(ForbiddenError) });
    }
  }
);
