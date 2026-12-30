import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { savePatient } from '@/app/(app)/patients/[id]/edit/actions';
import type { Actor } from '@/auth/permissions';
import { NEW_PATIENT } from '@/components/patients/patient-fields';
import { type Db, getDb } from '@/db/client';
import { admissions, bills, doctorLeaves, patients } from '@/db/schema';
import { ageLabel } from '@/domain/dates';
import { ForbiddenError } from '@/domain/errors';
import {
  cancelBill,
  createBill,
  insertBill,
  recordPayment,
  refundPayment,
} from '@/services/bills';
import {
  dues,
  duesTotal,
  patientAdmissions,
  patientBalance,
  patientVisits,
  recentPatients,
} from '@/services/patient-history';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAdmission,
  makeAppointment,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makeService,
  makeSitting,
} from '../helpers/fixtures';

const requireUser = vi.hoisted(() => vi.fn<() => Promise<Actor>>());
vi.mock('@/auth/session', () => ({ requireUser }));
vi.mock('@/db/client', () => ({ getDb: vi.fn() }));

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharmacy: Actor;
let lab: Actor;
let doctorId: number;
let sittingId: number;
let testId: number;
let medicineId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  vi.mocked(getDb).mockResolvedValue(db);
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharmacy = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  doctorId = (await makeDoctor(db, { name: 'Dr Visit' })).id;
  sittingId = (await makeSitting(db, { doctorId })).id;
  testId = (await makeService(db, { dept: 'lab', pricePaise: 30_000 })).id;
  medicineId = (await makeMedicine(db)).id;
  await makeBatch(db, { createdBy: owner.id, medicineId });
});
afterAll(() => testDb.close());

const newPatient = () => makePatient(db, { createdBy: front.id, phone: '9811111111' });

const base = () => ({ requestId: randomUUID(), discountPaise: 0, payments: [] });

/** Rs 500, with this much paid in cash. */
const opdBill = async (patientId: number, paidPaise = 0, appointmentId?: number) =>
  createBill(db, front, {
    ...base(),
    type: 'opd',
    patientId,
    appointmentId,
    lines: [{ kind: 'consultation', doctorId, visitType: 'new' }],
    payments: paidPaise > 0 ? [{ mode: 'cash', amountPaise: paidPaise }] : [],
  });

/** Rs 300. */
const labBill = (patientId: number, onIpdAccount = false) =>
  createBill(db, lab, {
    ...base(),
    type: 'lab',
    patientId,
    onIpdAccount,
    lines: [{ kind: 'lab_test', serviceId: testId }],
  });

/** Rs 100. */
const pharmacyBill = (patientId: number) =>
  createBill(db, pharmacy, {
    ...base(),
    type: 'pharmacy',
    patientId,
    lines: [{ kind: 'medicine', medicineId, qty: 10 }],
  });

/** A final bill of Rs 200 on which this much was paid as a deposit. */
async function finalBill(patientId: number, depositPaise: number) {
  const { id: admissionId } = await makeAdmission(db, {
    patientId,
    doctorId,
    createdBy: front.id,
  });
  await recordPayment(db, front, {
    requestId: randomUUID(),
    admissionId,
    mode: 'upi',
    amountPaise: depositPaise,
  });
  return db.transaction(async (tx) => {
    const bill = await insertBill(tx, front, {
      ...base(),
      type: 'ipd',
      patientId,
      admissionId,
      lines: [
        {
          kind: 'service',
          description: 'Room',
          qty: 1,
          unitPricePaise: 20_000,
          grossPaise: 20_000,
          gstRateBp: 0,
        },
      ],
    });
    await tx
      .update(admissions)
      .set({ status: 'discharged', dischargedAt: new Date(), finalBillId: bill.billId })
      .where(eq(admissions.id, admissionId));
    return bill;
  });
}

const backdate = (billId: number, day: string) =>
  db
    .update(bills)
    .set({ createdAt: new Date(`${day}T10:00:00+05:30`) })
    .where(eq(bills.id, billId));

describe('dues', () => {
  test('lists bills with a balance, the oldest first, with who to call', async () => {
    const patient = await newPatient();
    const recent = await opdBill(patient.id, 20_000);
    const old = await labBill(patient.id);
    await backdate(old.billId, '2026-01-05');
    const rows = (await dues(db, front)).filter((row) => row.patientId === patient.id);
    expect(rows.map((row) => row.id)).toEqual([old.billId, recent.billId]);
    expect(rows[1]).toMatchObject({
      billNo: recent.billNo,
      type: 'opd',
      patientName: patient.name,
      uhid: patient.uhid,
      phone: '9811111111',
      totalPaise: 50_000,
      paidPaise: 20_000,
      balancePaise: 30_000,
    });
  });

  test('leaves out cancelled, fully paid, overpaid and on-IPD-account bills', async () => {
    const patient = await newPatient();
    const cancelled = await opdBill(patient.id);
    await cancelBill(db, owner, { billId: cancelled.billId, reason: 'Wrong doctor' });
    await opdBill(patient.id, 50_000);
    await finalBill(patient.id, 70_000);
    await makeAdmission(db, { patientId: patient.id, doctorId, createdBy: front.id });
    await labBill(patient.id, true);
    const ids = (await dues(db, front)).map((row) => row.patientId);
    expect(ids).not.toContain(patient.id);
  });

  test('a bill comes back when its payment is refunded', async () => {
    const patient = await newPatient();
    const { billId } = await opdBill(patient.id, 50_000);
    await refundPayment(db, owner, {
      requestId: randomUUID(),
      billId,
      mode: 'cash',
      amountPaise: 10_000,
      reason: 'Paid too much',
    });
    const row = (await dues(db, owner)).find(({ id }) => id === billId);
    expect(row?.balancePaise).toBe(10_000);
  });

  test('is for the front desk and the owner', async () => {
    for (const actor of [pharmacy, lab]) {
      await expect(dues(db, actor)).rejects.toThrow(ForbiddenError);
      await expect(duesTotal(db, actor)).rejects.toThrow(ForbiddenError);
    }
  });

  test('has a total of all bills, also when only the first are asked for', async () => {
    const patient = await newPatient();
    for (const paidPaise of [0, 10_000, 45_000, 50_000]) {
      await opdBill(patient.id, paidPaise);
    }
    const all = await dues(db, front);
    expect(all.length).toBeGreaterThan(3);
    const paise = all.reduce((sum, bill) => sum + bill.balancePaise, 0);
    expect(await duesTotal(db, front)).toEqual({ count: all.length, paise });
    expect(await dues(db, front, { limit: 2 })).toEqual(all.slice(0, 2));
  });
});

describe('patientBalance', () => {
  test('adds up only the open bills this desk may read', async () => {
    const patient = await newPatient();
    expect(await patientBalance(db, front, patient.id)).toBe(0);
    await opdBill(patient.id, 20_000);
    await labBill(patient.id);
    await pharmacyBill(patient.id);
    const cancelled = await opdBill(patient.id);
    await cancelBill(db, owner, { billId: cancelled.billId, reason: 'Twice' });
    await makeAdmission(db, { patientId: patient.id, doctorId, createdBy: front.id });
    await labBill(patient.id, true);

    expect(await patientBalance(db, front, patient.id)).toBe(70_000);
    expect(await patientBalance(db, pharmacy, patient.id)).toBe(10_000);
    expect(await patientBalance(db, lab, patient.id)).toBe(30_000);
  });

  test('is below zero when deposits were more than the final bill', async () => {
    const patient = await newPatient();
    await finalBill(patient.id, 70_000);
    expect(await patientBalance(db, front, patient.id)).toBe(-50_000);
  });
});

describe('patientVisits', () => {
  test('shows the latest day first, with doctor, token and the bill', async () => {
    const patient = await newPatient();
    const visit = { patientId: patient.id, doctorId, sittingId, createdBy: front.id };
    const first = await makeAppointment(db, { ...visit, date: '2026-03-02', tokenNo: 4 });
    const later = await makeAppointment(db, {
      ...{ ...visit, date: '2026-03-09', visitType: 'follow_up' },
    });
    const other = await newPatient();
    await makeAppointment(db, { ...visit, patientId: other.id });
    const { billId, billNo } = await opdBill(patient.id, 0, first.id);
    await db
      .insert(doctorLeaves)
      .values({ doctorId, date: '2026-03-09', createdBy: front.id });

    const rows = await patientVisits(db, front, { patientId: patient.id, limit: 10 });
    expect(rows.map((row) => row.id)).toEqual([later.id, first.id]);
    expect(rows[0]).toMatchObject({
      ...{ billId: null, billNo: null, feePaise: 20_000 },
      isAway: true,
    });
    expect(rows[1]).toMatchObject({
      date: '2026-03-02',
      startTime: '10:00:00',
      tokenNo: 4,
      doctorId,
      doctorName: 'Dr Visit',
      isAway: false,
      visitType: 'new',
      feePaise: 50_000,
      status: 'booked',
      billId,
      billNo,
    });
    const latest = await patientVisits(db, front, { patientId: patient.id, limit: 1 });
    expect(latest.map((row) => row.id)).toEqual([later.id]);
  });

  test('is for the front desk', async () => {
    const input = { patientId: 1, limit: 10 };
    await expect(patientVisits(db, pharmacy, input)).rejects.toThrow(ForbiddenError);
    await expect(patientVisits(db, lab, input)).rejects.toThrow(ForbiddenError);
  });
});

test('patientAdmissions shows the current stay first, to every desk', async () => {
  const patient = await newPatient();
  const { billId, billNo } = await finalBill(patient.id, 20_000);
  const current = await makeAdmission(db, {
    patientId: patient.id,
    doctorId,
    createdBy: front.id,
    room: 'Room 2',
  });
  const rows = await patientAdmissions(db, pharmacy, patient.id);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    id: current.id,
    ipNo: current.ipNo,
    status: 'admitted',
    room: 'Room 2',
    doctorName: 'Dr Visit',
    finalBillId: null,
  });
  expect(rows[1]).toMatchObject({
    status: 'discharged',
    finalBillId: billId,
    finalBillNo: billNo,
  });
});

test('recentPatients gives the last 20 registered, the newest first', async () => {
  const ids: number[] = [];
  for (let i = 0; i < 21; i++) ids.unshift((await newPatient()).id);
  const recent = await recentPatients(db, lab);
  expect(recent.map((patient) => patient.id)).toEqual(ids.slice(0, 20));
});

describe('editing a patient', () => {
  const dob = '1990-01-17';
  const years = String(Number(ageLabel(dob).split(' ')[0]));

  /** Saves the form, which ends on the patient's page, and reads the patient again. */
  async function save(typed: Partial<typeof NEW_PATIENT>) {
    requireUser.mockResolvedValue(front);
    const { id } = await makePatient(db, { createdBy: front.id, dob });
    const input = { ...NEW_PATIENT, name: 'Asha', sex: 'female' as const, ...typed };
    await expect(savePatient({ ok: false }, { ...input, patientId: id })).rejects.toThrow(
      'NEXT_REDIRECT'
    );
    const [row] = await db.select().from(patients).where(eq(patients.id, id));
    return row!;
  }

  test('keeps the estimated birth date when the age was not changed', async () => {
    expect(await save({ years })).toMatchObject({
      name: 'Asha',
      dob,
      dobEstimated: true,
    });
  });

  test('takes a new age, or an exact date of birth', async () => {
    const older = await save({ years: String(Number(years) + 1) });
    expect(ageLabel(older.dob)).toBe(`${Number(years) + 1} y`);
    expect(await save({ years, dob: '1990-02-03' })).toMatchObject({
      dob: '1990-02-03',
      dobEstimated: false,
    });
  });
});
