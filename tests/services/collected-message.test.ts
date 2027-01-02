import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { addVisitItems, collectVisitFee } from '@/app/(app)/opd/actions';
import type { ActionState } from '@/auth/action';
import type { Actor } from '@/auth/permissions';
import { takePayment } from '@/components/payments/actions';
import { getDb } from '@/db/client';
import { billItems, payments } from '@/db/schema';
import { paymentsTaken } from '@/services/bills';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAppointment,
  makeDoctor,
  makePatient,
  makeSitting,
} from '../helpers/fixtures';

const requireUser = vi.hoisted(() => vi.fn<() => Promise<Actor>>());
vi.mock('@/auth/session', () => ({ requireUser }));
vi.mock('@/db/client', () => ({ getDb: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/services/bills', async (original) => {
  const real = await original<{ paymentsTaken: () => Promise<unknown> }>();
  return { ...real, paymentsTaken: vi.fn(real.paymentsTaken) };
});

const IDLE: ActionState = { ok: false };

let testDb: TestDb;
beforeAll(async () => {
  testDb = await createTestDb();
  vi.mocked(getDb).mockResolvedValue(testDb.db);
});
afterAll(() => testDb.close());

test('money that is saved is never answered with "Nothing was saved"', async () => {
  const { db } = testDb;
  const desk = await makeActor(db, 'front_desk');
  requireUser.mockResolvedValue(desk);
  const { id: doctorId } = await makeDoctor(db);
  const { id: sittingId } = await makeSitting(db, { doctorId });
  const { id: patientId } = await makePatient(db, { createdBy: desk.id });
  const visit = { doctorId, sittingId, patientId, createdBy: desk.id };
  const { id: appointmentId } = await makeAppointment(db, visit);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const breakOnce = () =>
    vi.mocked(paymentsTaken).mockRejectedValueOnce(new Error('connection lost'));

  breakOnce();
  const fee = await collectVisitFee(IDLE, {
    ...{ appointmentId, requestId: randomUUID(), lines: [] },
    ...{ discount: '', discountReason: '' },
    payments: [{ mode: 'cash', amount: '300', reference: '' }],
  });
  expect(fee).toEqual({ ok: true, data: { billId: expect.any(Number), taken: null } });
  expect(await db.$count(payments)).toBe(1);

  breakOnce();
  const { billId } = fee.data!;
  const balance = (amount: string) =>
    takePayment(IDLE, {
      ...{ requestId: randomUUID(), target: { billId } },
      payments: [{ mode: 'upi', amount, reference: '' }],
    });
  expect(await balance('100')).toEqual({ ok: true, data: { taken: null } });
  expect(await db.$count(payments)).toBe(2);
  expect(log).toHaveBeenCalledTimes(2);

  expect((await balance('50')).data).toEqual({
    taken: [{ mode: 'upi', amountPaise: 50_00 }],
  });
});

test('items are added at most 100 at once', async () => {
  const { db } = testDb;
  const desk = await makeActor(db, 'front_desk');
  requireUser.mockResolvedValue(desk);
  const { id: doctorId } = await makeDoctor(db);
  const { id: sittingId } = await makeSitting(db, { doctorId });
  const { id: patientId } = await makePatient(db, { createdBy: desk.id });
  const visit = { doctorId, sittingId, patientId, createdBy: desk.id };
  const { id: appointmentId } = await makeAppointment(db, visit);
  const fee = await collectVisitFee(IDLE, {
    ...{ appointmentId, requestId: randomUUID(), lines: [], payments: [] },
    ...{ discount: '', discountReason: '' },
  });
  const { billId } = fee.data!;
  const count = () => db.$count(billItems, eq(billItems.billId, billId));
  const add = (items: number) =>
    addVisitItems(IDLE, {
      ...{ billId, requestId: randomUUID(), payments: [] },
      lines: Array.from({ length: items }, () => ({
        ...{ kind: 'custom' as const, description: 'Dressing', amount: '1' },
      })),
    });
  expect((await add(101)).fieldErrors).toEqual({
    lines: 'Add at most 100 items at once.',
  });
  expect(await count()).toBe(1);
  expect((await add(100)).ok).toBe(true);
  expect(await count()).toBe(101);
});
