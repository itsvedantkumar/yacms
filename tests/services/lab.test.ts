import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { bills } from '@/db/schema';
import { ConflictError, ForbiddenError, NotFoundError } from '@/domain/errors';
import {
  cancelBill,
  createBill,
  type CreateBillInput,
  getBill,
  recordPayment,
} from '@/services/bills';
import { labWorklist, setLabStatus } from '@/services/lab';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAdmission,
  makeDoctor,
  makePatient,
  makeService,
} from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let lab: Actor;
let doctorId: number;
let patientId: number;
let bloodCount: number;
let thyroid: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  doctorId = (await makeDoctor(db, { name: 'Dr Referrer' })).id;
  const dept = 'lab';
  bloodCount = (await makeService(db, { name: 'Blood count', dept, pricePaise: 30_000 }))
    .id;
  thyroid = (await makeService(db, { name: 'Thyroid', dept, pricePaise: 55_000 })).id;
});
afterAll(() => testDb.close());
beforeEach(async () => {
  patientId = (await makePatient(db, { createdBy: front.id })).id;
});

async function labBill(input: Partial<CreateBillInput> = {}): Promise<number> {
  const { billId } = await createBill(db, lab, {
    requestId: randomUUID(),
    type: 'lab',
    patientId,
    lines: [{ kind: 'lab_test', serviceId: bloodCount }],
    discountPaise: 0,
    payments: [],
    ...input,
  });
  return billId;
}

const inWorklist = async (billId: number) =>
  (await labWorklist(db, lab)).find((row) => row.id === billId);

const statusOf = async (billId: number) =>
  (await getBill(db, lab, billId)).bill.labStatus;

test('a bill with two tests totals their prices and waits for its sample', async () => {
  const billId = await labBill({
    doctorId,
    lines: [
      { kind: 'lab_test', serviceId: thyroid },
      { kind: 'lab_test', serviceId: bloodCount },
    ],
  });
  expect((await getBill(db, lab, billId)).bill.totalPaise).toBe(85_000);
  expect(await inWorklist(billId)).toMatchObject({
    labStatus: 'sample_pending',
    tests: ['Thyroid', 'Blood count'],
    referredBy: 'Dr Referrer',
    balancePaise: 85_000,
    patient: { id: patientId },
  });
});

describe('the worklist', () => {
  test('keeps a bill until its report is ready', async () => {
    const billId = await labBill();
    await setLabStatus(db, lab, { billId, status: 'sample_taken' });
    expect((await inWorklist(billId))?.labStatus).toBe('sample_taken');
    await setLabStatus(db, lab, { billId, status: 'report_ready' });
    expect(await inWorklist(billId)).toBeUndefined();
    expect(await statusOf(billId)).toBe('report_ready');
  });

  test('is oldest first', async () => {
    const early = await labBill();
    const late = await labBill();
    const middle = await labBill();
    const setTime = (id: number, time: string) =>
      db
        .update(bills)
        .set({ createdAt: new Date(time) })
        .where(eq(bills.id, id));
    await setTime(early, '2026-01-01T05:00:00Z');
    await setTime(middle, '2026-01-01T06:00:00Z');
    await setTime(late, '2026-01-01T07:00:00Z');
    const ids = (await labWorklist(db, lab)).map((row) => row.id);
    expect(ids.slice(0, 3)).toEqual([early, middle, late]);
  });

  test('drops a cancelled bill, whose status can no longer change', async () => {
    const billId = await labBill();
    await cancelBill(db, owner, { billId, reason: 'Wrong patient' });
    expect(await inWorklist(billId)).toBeUndefined();
    await expect(
      setLabStatus(db, lab, { billId, status: 'sample_taken' })
    ).rejects.toThrow(new ConflictError('This bill was cancelled.'));
    expect(await statusOf(billId)).toBe('sample_pending');
  });

  test('shows money due, but none on an IPD account', async () => {
    const counter = await labBill({ prescriberName: 'Dr Outside' });
    await recordPayment(db, lab, {
      requestId: randomUUID(),
      billId: counter,
      mode: 'cash',
      amountPaise: 10_000,
    });
    expect(await inWorklist(counter)).toMatchObject({
      balancePaise: 20_000,
      paidPaise: 10_000,
      referredBy: 'Dr Outside',
    });
    await makeAdmission(db, { patientId, doctorId, createdBy: front.id });
    expect((await inWorklist(await labBill({ onIpdAccount: true })))?.balancePaise).toBe(
      0
    );
  });
});

describe('the status', () => {
  test('cannot skip a step or go back', async () => {
    const billId = await labBill();
    await expect(
      setLabStatus(db, lab, { billId, status: 'report_ready' })
    ).rejects.toThrow(ConflictError);
    expect(await statusOf(billId)).toBe('sample_pending');

    await setLabStatus(db, lab, { billId, status: 'sample_taken' });
    await setLabStatus(db, lab, { billId, status: 'report_ready' });
    await expect(
      setLabStatus(db, lab, { billId, status: 'sample_taken' })
    ).rejects.toThrow(ConflictError);
    expect(await statusOf(billId)).toBe('report_ready');
  });

  test('moves one step when several people click at once', async () => {
    const billId = await labBill();
    await Promise.all(
      Array.from({ length: 10 }, () =>
        setLabStatus(db, lab, { billId, status: 'sample_taken' })
      )
    );
    expect(await statusOf(billId)).toBe('sample_taken');
  });

  test('does not move on a bill that is being cancelled', async () => {
    const billId = await labBill();
    await Promise.allSettled([
      cancelBill(db, owner, { billId, reason: 'Wrong patient' }),
      setLabStatus(db, lab, { billId, status: 'sample_taken' }),
    ]);
    expect((await getBill(db, lab, billId)).bill.status).toBe('cancelled');
    expect(await inWorklist(billId)).toBeUndefined();
  });

  test('exists only on lab bills', async () => {
    const opd = await makeService(db, { dept: 'opd' });
    const { billId } = await createBill(db, front, {
      requestId: randomUUID(),
      type: 'opd',
      patientId,
      lines: [{ kind: 'service', serviceId: opd.id, qty: 1 }],
      discountPaise: 0,
      payments: [],
    });
    for (const id of [billId, 999_999]) {
      await expect(
        setLabStatus(db, lab, { billId: id, status: 'sample_taken' })
      ).rejects.toThrow(NotFoundError);
    }
  });
});

test('only the lab and the owner see the worklist and change a status', async () => {
  const billId = await labBill();
  for (const actor of [front, pharm]) {
    await expect(labWorklist(db, actor)).rejects.toThrow(ForbiddenError);
    await expect(
      setLabStatus(db, actor, { billId, status: 'sample_taken' })
    ).rejects.toThrow(ForbiddenError);
  }
  expect(await statusOf(billId)).toBe('sample_pending');
  await setLabStatus(db, owner, { billId, status: 'sample_taken' });
  expect(await statusOf(billId)).toBe('sample_taken');
});
