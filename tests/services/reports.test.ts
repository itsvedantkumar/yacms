import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import {
  auditHref,
  auditReason,
  auditSentence,
  SENTENCES,
} from '@/app/(app)/reports/audit/sentence';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  admissionCharges,
  admissions,
  auditLog,
  bills,
  doctors,
  stockMovements,
} from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ForbiddenError, NotFoundError } from '@/domain/errors';
import { getAdmission } from '@/services/admissions';
import { bookVisit, cancelAppointment, moveVisit } from '@/services/appointments';
import { logAudit } from '@/services/audit';
import {
  cancelBill,
  correctPaymentMode,
  createBill,
  type CreateBillInput,
  createShareLink,
  getBill,
  insertBill,
  type PreparedLine,
  recordPayment,
  refundPayment,
  turnOffShareLinks,
} from '@/services/bills';
import { getPatient, updatePatient } from '@/services/patients';
import { auditTrail, dayEnd, doctorWise, statement } from '@/services/reports';
import { type MedicineInput, receiveStock, saveMedicine } from '@/services/stock';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAdmission,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makeService,
  makeSitting,
} from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let lab: Actor;
let patientId: number;
let doctorId: number;
let medicineId: number;
let batchId: number;
let labTestId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  // Rs 10 a unit.
  medicineId = (await makeMedicine(db, { name: 'Paracetamol' })).id;
  const stock = { createdBy: owner.id, medicineId, qtyOnHand: 1000 };
  batchId = (await makeBatch(db, stock)).id;
  labTestId = (await makeService(db, { dept: 'lab', pricePaise: 30_000 })).id;
});
afterAll(() => testDb.close());
beforeEach(async () => {
  patientId = (await makePatient(db, { createdBy: front.id })).id;
  // A new visit costs Rs 1,000, of which the doctor gets 70%.
  doctorId = (await makeDoctor(db, { newFeePaise: 100_000 })).id;
});
afterEach(() => void vi.useRealTimers());

/** Every test has days of its own, because the reports cover the whole clinic. */
const at = (indiaTime: string) =>
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${indiaTime}+05:30`) });

const make = (actor: Actor, input: Partial<CreateBillInput>) =>
  createBill(db, actor, {
    requestId: randomUUID(),
    type: 'opd',
    patientId,
    lines: [{ kind: 'consultation', doctorId, visitType: 'new' }],
    discountPaise: 0,
    payments: [],
    ...input,
  });
const visit = (input: Partial<CreateBillInput> = {}) => make(front, input);
const sale = (qty: number, input: Partial<CreateBillInput> = {}) =>
  make(pharm, {
    type: 'pharmacy',
    lines: [{ kind: 'medicine', medicineId, qty }],
    ...input,
  });
const deposit = (admissionId: number, amountPaise: number) =>
  recordPayment(db, front, {
    requestId: randomUUID(),
    admissionId,
    mode: 'cash',
    amountPaise,
  });
const admit = async () =>
  (await makeAdmission(db, { createdBy: front.id, patientId, doctorId })).id;

/** Makes the final bill: two room days of Rs 1,500 and the bill on account. */
async function discharge(admissionId: number, linkedBillId: number) {
  const line = (paise: number, values: Partial<PreparedLine>): PreparedLine => ({
    kind: 'service',
    description: 'Room',
    qty: 1,
    unitPricePaise: paise,
    grossPaise: paise,
    gstRateBp: 0,
    ...values,
  });
  const [linked] = await db.select().from(bills).where(eq(bills.id, linkedBillId));
  await db.transaction(async (tx) => {
    const { billId } = await insertBill(tx, front, {
      requestId: randomUUID(),
      type: 'ipd',
      patientId,
      admissionId,
      lines: [
        line(150_000, { qty: 2, grossPaise: 300_000 }),
        line(linked!.totalPaise, { kind: 'linked_bill', linkedBillId }),
      ],
      discountPaise: 0,
      payments: [],
    });
    await tx
      .update(admissions)
      .set({ status: 'discharged', finalBillId: billId })
      .where(eq(admissions.id, admissionId));
  });
}

// Day-end collection

test('a day shows payments minus refunds, by mode and by person', async () => {
  at('2026-05-04T10:00:00');
  const { billId } = await visit({ payments: [{ mode: 'cash', amountPaise: 50_000 }] });
  await sale(30, { payments: [{ mode: 'upi', amountPaise: 30_000 }] });
  await refundPayment(db, owner, {
    requestId: randomUUID(),
    billId,
    mode: 'cash',
    amountPaise: 10_000,
    reason: 'Charged too much',
  });

  const all = await dayEnd(db, owner, { date: '2026-05-04' });
  expect(all.totals).toEqual({
    cashPaise: 40_000,
    upiPaise: 30_000,
    cardPaise: 0,
    bankPaise: 0,
    totalPaise: 70_000,
    refundedPaise: 10_000,
  });
  expect(all.staff.map((row) => [row.userId, row.totalPaise])).toEqual([
    [owner.id, -10_000],
    [front.id, 50_000],
    [pharm.id, 30_000],
  ]);
});

test('a day lists every payment, deposit and refund that it adds up', async () => {
  at('2026-05-20T10:00:00');
  const { billId, billNo } = await visit({
    payments: [
      { mode: 'cash', amountPaise: 60_000 },
      { mode: 'upi', amountPaise: 40_000, reference: 'UTR 9' },
    ],
  });
  const admissionId = await admit();
  await deposit(admissionId, 200_000);
  await sale(10, { payments: [{ mode: 'cash', amountPaise: 10_000 }] });
  await refundPayment(db, owner, {
    requestId: randomUUID(),
    billId,
    mode: 'cash',
    amountPaise: 5_000,
    reason: 'Charged too much',
  });
  at('2026-05-21T00:00:00');
  await visit({ payments: [{ mode: 'cash', amountPaise: 1_000 }] });

  const day = await dayEnd(db, owner, { date: '2026-05-20' });
  expect(day.payments.map((p) => [p.kind, p.mode, p.amountPaise, p.byName])).toEqual([
    ['payment', 'cash', 60_000, front.name],
    ['payment', 'upi', 40_000, front.name],
    ['payment', 'cash', 200_000, front.name],
    ['payment', 'cash', 10_000, pharm.name],
    ['refund', 'cash', -5_000, owner.name],
  ]);
  const listed = day.payments.reduce((sum, p) => sum + p.amountPaise, 0);
  expect(listed).toBe(day.totals.totalPaise);
  expect(day.payments[1]).toMatchObject({ billId, billNo, reference: 'UTR 9' });
  expect(day.payments[2]).toMatchObject({ billId: null, admissionId });

  const own = await dayEnd(db, pharm, { date: '2026-05-20' });
  expect(own.payments.map((p) => p.amountPaise)).toEqual([10_000]);
});

test('a corrected payment moves to its right mode', async () => {
  at('2026-05-22T10:00:00');
  await visit({ payments: [{ mode: 'cash', amountPaise: 50_000 }] });
  const report = () => dayEnd(db, owner, { date: '2026-05-22' });
  const paymentId = (await report()).payments[0]!.id;
  await correctPaymentMode(db, owner, {
    paymentId,
    mode: 'upi',
    reason: 'Paid by phone',
  });

  const after = await report();
  expect(after.totals).toMatchObject({ cashPaise: 0, upiPaise: 50_000 });
  expect(after.payments).toMatchObject([{ id: paymentId, correctedFrom: 'cash' }]);
  const [entry] = (await auditTrail(db, owner, { page: 1 })).entries;
  expect(auditSentence(entry!)).toMatch(
    /^Corrected ₹500 on receipt RCP\/\S+ from Cash to UPI$/
  );
  expect(entry).toMatchObject({ paymentId, reason: 'Paid by phone' });
});

test('someone who is not the owner sees only their own money and bills', async () => {
  at('2026-05-05T10:00:00');
  await visit({ payments: [{ mode: 'cash', amountPaise: 50_000 }] });
  await sale(10, { discountPaise: 1_000, discountReason: 'Staff family' });
  const { billId } = await sale(30, { payments: [{ mode: 'upi', amountPaise: 30_000 }] });
  await cancelBill(db, owner, { billId, reason: 'Wrong strip', refundMode: 'upi' });

  const own = await dayEnd(db, front, { date: '2026-05-05' });
  expect(own.staff.map((row) => row.userId)).toEqual([front.id]);
  expect(own.totals.totalPaise).toBe(50_000);
  expect(own.departments.map((row) => row.type)).toEqual(['opd']);
  expect(own.discounts).toEqual([]);
  expect(own.cancelled).toEqual([]);
});

test('money just before and after midnight in India falls on its own day', async () => {
  const pay = (paise: number) =>
    visit({ payments: [{ mode: 'cash', amountPaise: paise }] });
  at('2026-05-06T23:59:59');
  await pay(10_000);
  at('2026-05-07T00:00:00');
  await pay(20_000);

  const cashOn = async (date: string) =>
    (await dayEnd(db, owner, { date })).totals.cashPaise;
  expect(await cashOn('2026-05-06')).toBe(10_000);
  expect(await cashOn('2026-05-07')).toBe(20_000);
});

test('a deposit counts on the day it is taken and not again when it is billed', async () => {
  at('2026-05-08T10:00:00');
  const admissionId = await admit();
  await deposit(admissionId, 200_000);
  const { billId: onAccount } = await sale(50, { onIpdAccount: true });
  at('2026-05-09T10:00:00');
  await discharge(admissionId, onAccount);

  const first = await dayEnd(db, owner, { date: '2026-05-08' });
  expect(first.totals.cashPaise).toBe(200_000);
  expect(first.departments).toMatchObject([{ type: 'pharmacy', totalPaise: 50_000 }]);
  const second = await dayEnd(db, owner, { date: '2026-05-09' });
  expect(second.staff).toEqual([]);
  // Without the pharmacy bill, which counted the day before.
  expect(second.departments).toMatchObject([{ type: 'ipd', totalPaise: 300_000 }]);
});

test('a day with only a refund is below zero', async () => {
  at('2026-05-10T10:00:00');
  const { billId, billNo } = await visit({
    payments: [{ mode: 'upi', amountPaise: 100_000 }],
  });
  at('2026-05-11T10:00:00');
  await cancelBill(db, owner, { billId, reason: 'Doctor left', refundMode: 'cash' });

  const day = await dayEnd(db, owner, { date: '2026-05-11' });
  expect(day.totals).toMatchObject({
    cashPaise: -100_000,
    upiPaise: 0,
    totalPaise: -100_000,
    refundedPaise: 100_000,
  });
  expect(day.departments).toEqual([]);
  expect(day.cancelled).toMatchObject([
    { billNo, reason: 'Doctor left', totalPaise: 100_000, byName: owner.name },
  ]);
  const before = await dayEnd(db, owner, { date: '2026-05-10' });
  expect(before.totals.upiPaise).toBe(100_000);
});

test('bills and discounts of the day, without cancelled bills', async () => {
  at('2026-05-12T10:00:00');
  const discount = { discountPaise: 10_000, discountReason: 'Senior citizen' };
  const { billNo } = await visit(discount);
  await visit();
  const wrong = await visit(discount);
  await cancelBill(db, owner, { billId: wrong.billId, reason: 'Entered twice' });

  const day = await dayEnd(db, owner, { date: '2026-05-12' });
  expect(day.departments).toEqual([
    { type: 'opd', count: 2, discountPaise: 10_000, totalPaise: 190_000 },
  ]);
  expect(day.discounts).toMatchObject([
    { billNo, discountPaise: 10_000, reason: 'Senior citizen', byName: front.name },
  ]);
  expect(day.cancelled).toMatchObject([{ billNo: wrong.billNo }]);
});

// Doctors' share

const june = { from: '2026-06-01', to: '2026-06-30' };
const doctorIn = async (days = june) =>
  (await doctorWise(db, owner, days)).doctors.find((row) => row.doctorId === doctorId);

test('70% of Rs 1,000 billed is Rs 700, and nothing once it is cancelled', async () => {
  at('2026-06-30T23:59:59');
  const { billId } = await visit();
  expect(await doctorIn()).toMatchObject({
    count: 1,
    amountPaise: 100_000,
    doctorPaise: 70_000,
    clinicPaise: 30_000,
  });
  expect(await doctorIn({ from: '2026-07-01', to: '2026-07-31' })).toBeUndefined();

  await cancelBill(db, owner, { billId, reason: 'Wrong doctor' });
  expect(await doctorIn()).toBeUndefined();
});

test('the share is taken after discount, at the rate the bill was made with', async () => {
  at('2026-06-15T10:00:00');
  await visit({ discountPaise: 20_000, discountReason: 'Senior citizen' });
  await db.update(doctors).set({ shareBp: 5000 }).where(eq(doctors.id, doctorId));
  await visit();
  expect(await doctorIn()).toMatchObject({
    count: 2,
    amountPaise: 180_000,
    doctorPaise: 56_000 + 50_000,
    clinicPaise: 24_000 + 50_000,
  });
});

test('half a paisa of share is rounded up on each line', async () => {
  at('2026-06-16T10:00:00');
  const odd = { shareBp: 5000, newFeePaise: 101 };
  await db.update(doctors).set(odd).where(eq(doctors.id, doctorId));
  await visit();
  await visit();
  expect(await doctorIn()).toMatchObject({ doctorPaise: 102, clinicPaise: 100 });
});

// Statement

test('a statement counts a pharmacy bill inside the final bill once', async () => {
  at('2026-07-01T10:00:00');
  await visit({ payments: [{ mode: 'cash', amountPaise: 40_000 }] });
  await make(lab, { type: 'lab', lines: [{ kind: 'lab_test', serviceId: labTestId }] });
  const admissionId = await admit();
  await deposit(admissionId, 200_000);
  const { billId: onAccount } = await sale(50, { onIpdAccount: true });
  at('2026-07-03T10:00:00');
  await discharge(admissionId, onAccount);

  const view = await statement(db, front, { patientId });
  expect(view.departments).toEqual([
    { type: 'opd', totalPaise: 100_000 },
    { type: 'ipd', totalPaise: 300_000 },
    { type: 'pharmacy', totalPaise: 50_000 },
    { type: 'lab', totalPaise: 30_000 },
  ]);
  expect(view).toMatchObject({
    billedPaise: 480_000,
    paidPaise: 240_000,
    balancePaise: 240_000,
    totalDuePaise: 240_000,
    admission: null,
  });
  expect(view.bills.map((bill) => bill.type)).toEqual(['opd', 'lab', 'pharmacy', 'ipd']);
  expect(view.payments.map((payment) => payment.amountPaise)).toEqual([40_000, 200_000]);

  // The pharmacy bill is of an earlier day, but the final bill still charges it.
  const lastDay = await statement(db, front, { patientId, from: '2026-07-03' });
  expect(lastDay.departments).toEqual([
    { type: 'ipd', totalPaise: 300_000 },
    { type: 'pharmacy', totalPaise: 50_000 },
  ]);
  expect(lastDay).toMatchObject({ balancePaise: 150_000, totalDuePaise: 240_000 });
  const firstDay = await statement(db, front, { patientId, to: '2026-07-01' });
  expect(firstDay).toMatchObject({ billedPaise: 130_000, balancePaise: 90_000 });
});

test('a cancelled bill is on the statement but not in its totals', async () => {
  at('2026-07-05T10:00:00');
  const { billId } = await visit({ payments: [{ mode: 'upi', amountPaise: 100_000 }] });
  await cancelBill(db, owner, { billId, reason: 'Wrong patient', refundMode: 'upi' });

  const view = await statement(db, front, { patientId });
  expect(view.bills).toMatchObject([{ status: 'cancelled' }]);
  expect(view.departments).toEqual([]);
  expect(view).toMatchObject({ billedPaise: 0, paidPaise: 0, balancePaise: 0 });
  expect(view.payments.map((payment) => payment.amountPaise)).toEqual([
    100_000, -100_000,
  ]);
});

test('a current admission is apart from what is billed', async () => {
  at('2026-07-06T10:00:00');
  const admissionId = await admit();
  await deposit(admissionId, 200_000);
  await sale(50, { onIpdAccount: true });
  const charge = {
    admissionId,
    description: 'Nursing',
    qty: 2,
    unitPricePaise: 50_000,
    gstRateBp: 0,
    chargedOn: '2026-07-06',
    createdBy: front.id,
  };
  const removed = { ...charge, removedAt: new Date(), removedBy: front.id };
  await db.insert(admissionCharges).values([charge, removed]);

  const view = await statement(db, front, { patientId });
  expect(view).toMatchObject({ billedPaise: 0, balancePaise: 0, departments: [] });
  expect(view.admission).toMatchObject({
    chargesPaise: 100_000,
    onAccountPaise: 50_000,
    roundOffPaise: 0,
    depositsPaise: 200_000,
    balancePaise: -50_000,
  });

  // Paise are rounded off as on the final bill, so it is what the stay itself shows.
  await db.insert(admissionCharges).values({ ...charge, qty: 1, unitPricePaise: 60_050 });
  const { admission } = await statement(db, front, { patientId });
  const { balancePaise } = await getAdmission(db, front, admissionId);
  expect(admission).toMatchObject({
    chargesPaise: 160_050,
    roundOffPaise: 50,
    balancePaise: 10_100,
  });
  expect(balancePaise).toBe(10_100);

  const lastWeek = await statement(db, front, { patientId, to: '2026-07-01' });
  expect(lastWeek.admission).toBeNull();
});

// Audit log

test('the log says what was changed and why, newest first', async () => {
  const { billId, billNo } = await visit({
    payments: [{ mode: 'cash', amountPaise: 100_000 }],
  });
  await cancelBill(db, owner, { billId, reason: 'Entered twice', refundMode: 'cash' });

  const [refund, cancel] = (await auditTrail(db, owner, { page: 1 })).entries;
  expect(auditSentence(refund!)).toMatch(/^Refunded ₹1,000 \(Cash\), voucher RCP\//);
  expect(refund).toMatchObject({ byName: owner.name, reason: 'Entered twice' });
  expect(auditSentence(cancel!)).toBe(`Cancelled bill ${billNo} of ₹1,000`);
  expect(cancel).toMatchObject({ billId, reason: 'Entered twice' });
});

test('the log finds the name behind every kind of record', async () => {
  const said = async (...entry: [string, string, number, object?]) => {
    await logAudit(db, owner, ...entry);
    const [latest] = (await auditTrail(db, owner, { page: 1 })).entries;
    return [auditSentence(latest!), latest!.reason];
  };
  const doctor = await makeDoctor(db, { name: 'Dr Rao' });
  const sitting = await makeSitting(db, { doctorId: doctor.id });
  expect(await said('sitting.add', 'sitting', sitting.id)).toEqual([
    'Added a sitting for Dr Rao',
    null,
  ]);
  const admissionId = await admit();
  const [stay] = await db.select().from(admissions).where(eq(admissions.id, admissionId));
  expect(await said('admission.update', 'admission', admissionId)).toEqual([
    `Changed the stay details of admission ${stay!.ipNo}`,
    null,
  ]);
  expect(await said('user.set_role', 'user', lab.id, { role: 'pharmacy' })).toEqual([
    `Changed the role of ${lab.name} to pharmacy`,
    null,
  ]);

  const movement = {
    batchId,
    kind: 'adjust' as const,
    qtyDelta: -4,
    createdBy: pharm.id,
  };
  const [broken] = await db
    .insert(stockMovements)
    .values([
      { ...movement, reason: 'Broken strip' },
      { ...movement, reason: 'Counted again' },
    ])
    .returning();
  const detail = { movementId: broken!.id, qtyDelta: -4 };
  expect(await said('stock.adjust', 'batch', batchId, detail)).toEqual([
    'Took 4 tablets of Paracetamol out of stock',
    'Broken strip',
  ]);
});

/** What the last entries say, oldest first, and which pages they lead to. */
async function lastSaid(count: number) {
  const { entries } = await auditTrail(db, owner, { page: 1 });
  return entries
    .slice(0, count)
    .toReversed()
    .map((entry) => [auditSentence(entry), auditHref(entry), auditReason(entry)]);
}

/** What the actions are about whose name does not begin with it. */
const ABOUT: Record<string, string> = {
  ...{ login: 'user', setup: 'user', settings: 'clinic_settings' },
  ...{ share_link: 'bill', charge: 'admission_charge', summary: 'admission' },
  ...{ stock: 'batch', payout_split: 'admission' },
};

test('the log has plain words for a record that is gone, and no link to it', async () => {
  const gone = 999_999;
  const detail = {
    ...{ billId: gone, admissionId: gone, doctorId: gone, movementId: gone },
    ...{ amountPaise: 10_000, totalPaise: 10_000, pricePaise: 10_000, mode: 'cash' },
    ...{ fromMode: 'upi', role: 'lab', fields: ['phone'], from: {}, to: {}, count: 2 },
    ...{ batchNo: 'B1', units: 900, qtyDelta: 900, packSize: 10, packMrpPaise: 5_000 },
    ...{ version: 2, fromPaise: 10_000 },
  };
  const said: Record<string, string> = {};
  for (const action of Object.keys(SENTENCES)) {
    const [about] = action.split('.');
    await logAudit(db, owner, action, ABOUT[about!] ?? about, gone, detail);
    const [[sentence, href]] = (await lastSaid(1)) as [[string, string | null]];
    expect(sentence, action).not.toMatch(/null|undefined/);
    expect(href, action).toBeNull();
    said[action] = sentence;
  }
  expect(said).toMatchObject({
    'login.failed': 'Wrong password for a removed record',
    'user.set_doctor':
      'Let a removed record sign discharge summaries as a removed record',
    'bill.create': 'Made bill a removed record of ₹100',
    'summary.sign':
      'Signed the discharge summary of admission a removed record, version 2',
    'stock.adjust': 'Added 900 units of a removed record to the stock',
    'batch.update':
      'Changed the manufacturing date of a removed record, batch no longer known, from empty to empty',
  });
});

test('the log says which details of a patient were changed, and leads to the patient', async () => {
  const patient = await getPatient(db, front, patientId);
  const { name, sex } = patient;
  const change = (details: object) =>
    updatePatient(db, front, { patientId, name, sex, ...details });
  await change({ name: 'Binu Das', birth: { years: 51 } });
  await change({ name: 'Binu Das', phone: '9811111113' });
  await change({ sex: 'other', address: 'MG Road', guardianName: 'Uma' });
  const who = `of patient ${patient.uhid}`;
  const href = `/patients/${patientId}`;
  expect(await lastSaid(3)).toEqual([
    [`Changed the name and age ${who}`, href, null],
    [`Changed the phone number ${who}`, href, null],
    [
      `Changed the name, sex, phone number, address and guardian's name ${who}`,
      ...[href, null],
    ],
  ]);
});

test('the log says which photos were kept or removed, and leads to where they are', async () => {
  const { uhid } = await getPatient(db, front, patientId);
  const deliveryId = randomUUID();
  const log = (action: string, detail: object, isPatient = false) =>
    logAudit(
      ...([db, owner, action, isPatient ? 'patient' : undefined] as const),
      isPatient ? patientId : undefined,
      detail
    );
  const prescription = { kind: 'prescription' };
  const bill = { kind: 'supplier_bill', deliveryId };
  await log('photo.add', { ...prescription, photos: 1, writtenOn: '2026-12-01' }, true);
  await log('photo.add', { ...bill, photos: 3 });
  await log('photo.remove', { ...prescription, deliveryId: null }, true);
  await log('photo.remove', bill);
  const [patient, delivery] = [
    `/patients/${patientId}`,
    `/pharmacy/deliveries/${deliveryId}`,
  ];
  expect(await lastSaid(4)).toEqual([
    [`Kept 1 photo of a prescription of patient ${uhid}`, patient, null],
    ["Kept 3 photos of a supplier's bill with a delivery", delivery, null],
    [`Removed a photo of a prescription of patient ${uhid}`, patient, null],
    ["Removed a photo of a supplier's bill", delivery, null],
  ]);
});

test('the log says from which day a visit was moved, and with which bill', async () => {
  at('2026-08-04T10:00:00');
  const sitting = await makeSitting(db, { doctorId });
  const visitOf = async (withFee: boolean) =>
    bookVisit(db, front, {
      ...{ patientId, sittingId: sitting.id, date: '2026-08-04', visitType: 'new' },
      openedAt: new Date(),
      fee: withFee
        ? { requestId: randomUUID(), lines: [], discountPaise: 0, payments: [] }
        : null,
    });
  const move = (appointmentId: number, date: string) =>
    moveVisit(db, front, { appointmentId, sittingId: sitting.id, date });
  const { uhid } = await getPatient(db, front, patientId);
  const paid = await visitOf(true);
  const { billNo } = (await getBill(db, front, paid.billId!)).bill;
  await move(paid.appointmentId, '2026-08-11');
  const unpaid = await visitOf(false);
  await move(unpaid.appointmentId, '2026-08-18');
  const moved = `Moved an OPD visit of patient ${uhid} from 4 Aug 2026`;
  const href = `/patients/${patientId}`;
  expect(await lastSaid(2)).toEqual([
    [`${moved} to 11 Aug 2026, with bill ${billNo}`, href, null],
    [`${moved} to 18 Aug 2026`, href, null],
  ]);
  // As it was written before the days were noted.
  await logAudit(db, front, 'appointment.move', 'appointment', unpaid.appointmentId);
  expect(await lastSaid(1)).toEqual([
    [
      `Moved an OPD visit of patient ${uhid}`,
      ...[href, 'Moved to 18 Aug 2026, 10:00 am, token 1'],
    ],
  ]);
});

test('the log says when a follow-up was booked that no visit allows', async () => {
  const sitting = await makeSitting(db, { doctorId });
  const { uhid } = await getPatient(db, front, patientId);
  const { appointmentId } = await bookVisit(db, front, {
    ...{ patientId, sittingId: sitting.id, date: istDate(), visitType: 'follow_up' },
    ...{ openedAt: new Date(), fee: null },
  });
  const said = (when: string) => [
    `Booked a follow-up for patient ${uhid} with no new visit to the same doctor ${when}`,
    ...[`/patients/${patientId}`, null],
  ];
  expect(await lastSaid(1)).toEqual([said('in the 7 days before')]);
  for (const [followUpDays, when] of [
    [1, 'in the day before'],
    [0, 'on the same day'],
  ] as const) {
    const about = ['appointment', appointmentId, { followUpDays }] as const;
    await logAudit(db, front, 'appointment.follow_up_override', ...about);
    expect(await lastSaid(1)).toEqual([said(when)]);
  }
  // Why it was cancelled later belongs to that entry only.
  await cancelAppointment(db, front, { appointmentId, reason: 'Did not come' });
  expect(await lastSaid(2)).toEqual([
    said('on the same day'),
    [
      `Cancelled an OPD visit of patient ${uhid}`,
      ...[`/patients/${patientId}`, 'Did not come'],
    ],
  ]);
});

test('the log says what was changed about a medicine and what stock came in', async () => {
  const input: MedicineInput = {
    ...{ name: 'Auditol 5', unit: 'tablet', reorderLevel: 0, gstRateBp: 500 },
    ...{ hsn: '3004', scheduleH1: true, isActive: true },
  };
  const { medicineId: id } = await saveMedicine(db, pharm, input);
  const save = (change: Partial<MedicineInput>) =>
    saveMedicine(db, pharm, { ...input, medicineId: id, ...change });
  await save({ scheduleH1: false });
  await save({ isActive: false, gstRateBp: 1800 });
  await save({ name: 'Auditol 10', manufacturer: 'Acme', reorderLevel: 20 });
  await receiveStock(db, pharm, {
    requestId: randomUUID(),
    rows: [
      {
        ...{ medicineId: id, batchNo: 'x-1', mfgDate: null, expiry: '2099-02-28' },
        ...{ packSize: 10, packMrpPaise: 1_00, packs: 3 },
      },
    ],
  });
  const { id: plainId, name } = await makeMedicine(db);
  await logAudit(db, pharm, 'medicine.create', 'medicine', plainId, {
    ...{ scheduleH1: false, gstRateBp: 0 },
  });
  const href = `/pharmacy/medicines/${id}`;
  expect(await lastSaid(6)).toEqual([
    ['Added the medicine Auditol 10, Schedule H1, GST 5%', href, null],
    ['Changed the medicine Auditol 10: no longer Schedule H1', href, null],
    [
      'Changed the medicine Auditol 10: now Schedule H1, GST from 5% to 18%, no longer sold',
      ...[href, null],
    ],
    [
      'Changed the medicine Auditol 10: GST from 18% to 5%, sold again, new name, manufacturer and running-low level',
      ...[href, null],
    ],
    [
      'Added 30 tablets of Auditol 10 to the stock, batch X-1, MRP ₹1 for 10 tablets',
      ...[href, null],
    ],
    [`Added the medicine ${name}, GST 0%`, `/pharmacy/medicines/${plainId}`, null],
  ]);
});

test('the log says who may sign for whom, and who may take money', async () => {
  const { id: signerId } = await makeDoctor(db, { name: 'Dr Rao' });
  const about = ['user', lab.id] as const;
  await logAudit(db, owner, 'user.rename', ...about);
  await logAudit(db, owner, 'user.set_doctor', ...about, { doctorId: signerId });
  await logAudit(db, owner, 'user.set_doctor', ...about, { doctorId: null });
  for (const staffBilling of [false, true]) {
    await logAudit(db, owner, 'settings.staff_billing', 'clinic_settings', 1, {
      staffBilling,
    });
  }
  const sentences = [
    `Changed the name of ${lab.name}`,
    `Let ${lab.name} sign discharge summaries as Dr Rao`,
    `Stopped ${lab.name} from signing discharge summaries`,
    'Let only the owner make bills and take payments in OPD, lab and pharmacy',
    'Let the staff make bills and take payments in OPD, lab and pharmacy',
  ];
  expect(await lastSaid(5)).toEqual(sentences.map((said) => [said, null, null]));
});

test('the log says which manufacturing date of a batch was changed', async () => {
  const batch = { createdBy: owner.id, medicineId, batchNo: 'MFG-7' };
  const { id } = await makeBatch(db, batch);
  for (const [from, to] of [
    [null, '2026-01-01'],
    ['2026-01-01', '2026-02-01'],
  ]) {
    const detail = { from: { mfgDate: from }, to: { mfgDate: to } };
    await logAudit(db, pharm, 'batch.update', 'batch', id, detail);
  }
  const what = 'Changed the manufacturing date of Paracetamol, batch MFG-7,';
  const href = `/pharmacy/medicines/${medicineId}`;
  expect(await lastSaid(2)).toEqual([
    [`${what} from empty to 01/2026`, href, null],
    [`${what} from 01/2026 to 02/2026`, href, null],
  ]);
});

test('the log says what happened to a stay and to its discharge summary', async () => {
  const admissionId = await admit();
  const [stay] = await db.select().from(admissions).where(eq(admissions.id, admissionId));
  const { ipNo } = stay!;
  for (const [action, detail] of [
    ['admission.create', {}],
    ['charge.repeat', { count: 1 }],
    ['charge.repeat', { count: 3 }],
    ['summary.create', { version: 1 }],
    ['summary.sign_failed', { version: 1 }],
    ['summary.sign', { version: 1 }],
    ['summary.reopen', { version: 2 }],
    ['summary.sign', { version: 2 }],
    ['admission.discharge', { billId: 1 }],
  ] as const) {
    await logAudit(db, front, action, 'admission', admissionId, detail);
  }
  const [charge] = await db
    .insert(admissionCharges)
    .values({
      ...{ admissionId, description: 'Oxygen', qty: 1, unitPricePaise: 40_000 },
      ...{ gstRateBp: 0, chargedOn: istDate(), createdBy: front.id },
      // Why it was removed later belongs to that entry only.
      ...{ removedAt: new Date(), removedBy: front.id, removeReason: 'Not given' },
    })
    .returning();
  await logAudit(db, front, 'charge.add', 'admission_charge', charge!.id);

  const summary = `the discharge summary of admission ${ipNo}`;
  const sentences = [
    `Admitted a patient, admission ${ipNo}`,
    `Added 1 charge of the last day again to admission ${ipNo}`,
    `Added 3 charges of the last day again to admission ${ipNo}`,
    `Started ${summary}`,
    `Wrong password for signing ${summary}`,
    `Signed ${summary}`,
    `Opened ${summary} again to correct it, now version 2`,
    `Signed ${summary}, version 2`,
    `Discharged the patient of admission ${ipNo}`,
    `Added the charge Oxygen to admission ${ipNo}`,
  ];
  const href = `/ipd/${admissionId}`;
  expect(await lastSaid(10)).toEqual(sentences.map((said) => [said, href, null]));
});

test('the log says which messages to patients were opened', async () => {
  const sitting = await makeSitting(db, { doctorId });
  const { uhid } = await getPatient(db, front, patientId);
  const { appointmentId } = await bookVisit(db, front, {
    ...{ patientId, sittingId: sitting.id, date: istDate(), visitType: 'new' },
    ...{ openedAt: new Date(), fee: null },
  });
  await cancelAppointment(db, front, { appointmentId, reason: 'Did not come' });
  await logAudit(db, front, 'patient.welcome', 'patient', patientId);
  await logAudit(db, front, 'appointment.review_ask', 'appointment', appointmentId);
  const sentences = [
    `Opened the welcome message for patient ${uhid} in WhatsApp`,
    `Opened the Google review request for patient ${uhid} in WhatsApp`,
  ];
  const href = `/patients/${patientId}`;
  expect(await lastSaid(2)).toEqual(sentences.map((said) => [said, href, null]));
});

test('the log says who shared a bill and who turned its links off', async () => {
  const { billId, billNo } = await visit();
  await createShareLink(db, front, billId);
  await turnOffShareLinks(db, front, billId);
  await cancelBill(db, owner, { billId, reason: 'Entered twice' });
  // Why it was cancelled later belongs to that entry only.
  expect((await lastSaid(3)).slice(0, 2)).toEqual([
    [`Made a link to share bill ${billNo}`, `/bills/${billId}`, null],
    [`Turned off the links to bill ${billNo}`, `/bills/${billId}`, null],
  ]);
});

test('the log says who made a bill and who took money', async () => {
  const cheaper = await visit({
    ...{ discountPaise: 10_000, discountReason: 'Neighbour' },
    payments: [{ mode: 'cash', amountPaise: 40_000 }],
  });
  const plain = await visit();
  const payment = await recordPayment(db, front, {
    ...{ requestId: randomUUID(), billId: cheaper.billId },
    ...{ mode: 'upi', amountPaise: 50_000 },
  });
  const kept = await deposit(await admit(), 200_000);
  await cancelBill(db, owner, { billId: plain.billId, reason: 'Entered twice' });

  expect((await lastSaid(5)).slice(0, 4)).toEqual([
    [
      `Made bill ${cheaper.billNo} of ₹900 after a discount of ₹100, ₹400 paid`,
      ...[`/bills/${cheaper.billId}`, null],
    ],
    // Why it was cancelled later belongs to that entry only.
    [`Made bill ${plain.billNo} of ₹1,000`, `/bills/${plain.billId}`, null],
    [
      `Took ₹500 (UPI), receipt ${payment.receiptNo}`,
      ...[`/payments/${payment.paymentId}/print`, null],
    ],
    [
      `Took a deposit of ₹2,000 (Cash), receipt ${kept.receiptNo}`,
      ...[`/payments/${kept.paymentId}/print`, null],
    ],
  ]);
});

test('a long log comes in pages of 50 that do not overlap', async () => {
  await db.delete(auditLog);
  for (let i = 0; i < 60; i++) await logAudit(db, owner, 'login', 'user', owner.id);
  const first = await auditTrail(db, owner, { page: 1 });
  const second = await auditTrail(db, owner, { page: 2 });
  expect(first.entries).toHaveLength(50);
  expect(first.hasMore).toBe(true);
  expect(second.entries).toHaveLength(10);
  expect(second.hasMore).toBe(false);
  expect(second.entries[0]!.id).toBeLessThan(first.entries.at(-1)!.id);
});

// Who may see what

test('reports are refused to those who may not see them', async () => {
  for (const actor of [front, pharm, lab]) {
    await expect(doctorWise(db, actor, june)).rejects.toThrow(ForbiddenError);
    await expect(auditTrail(db, actor, { page: 1 })).rejects.toThrow(ForbiddenError);
  }
  for (const actor of [pharm, lab]) {
    await expect(statement(db, actor, { patientId })).rejects.toThrow(ForbiddenError);
  }
  await expect(statement(db, front, { patientId: 999_999 })).rejects.toThrow(
    NotFoundError
  );
});
