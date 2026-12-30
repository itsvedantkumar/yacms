import { and, eq, gt } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import type { Actor, Role } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, bills, payments, users } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ForbiddenError } from '@/domain/errors';
import { listAdmitted } from '@/services/admissions';
import { cancelBill } from '@/services/bills';
import type { BillType } from '@/services/bills/insert';
import {
  admittedNow,
  collectedByThisTimeLastWeek,
  collectedByType,
  collectedToday,
  collectionByDay,
} from '@/services/home-numbers';
import { dayEnd } from '@/services/reports';
import { seedDemo } from '../../scripts/demo/seed';
import { createTestDb, type TestDb } from '../helpers/db';

let testDb: TestDb;
let db: Db;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  const password = 'demo-password';
  await seedDemo(db, {
    ...{ owner: password, front_desk: password, pharmacy: password, lab: password },
    doctor: password,
  });
}, 60_000);
afterEach(() => {
  vi.useRealTimers();
});
afterAll(() => testDb.close());

async function actorOf(role: Role): Promise<Actor> {
  const [user] = await db.select().from(users).where(eq(users.role, role));
  return { id: user!.id, role, name: user!.fullName };
}

const sumOf = (rows: { paise: number }[]) =>
  rows.reduce((total, { paise }) => total + paise, 0);

test('the number of admitted patients is what the list adds up to', async () => {
  const desk = await actorOf('front_desk');
  const admitted = await listAdmitted(db, desk);
  const isToday = ({ admittedAt }: { admittedAt: Date }) =>
    istDate(admittedAt) === istDate();
  expect(await admittedNow(db, desk)).toEqual({
    now: admitted.length,
    today: admitted.filter(isToday).length,
  });

  const last = admitted.at(-1)!;
  await db
    .update(admissions)
    .set({ admittedAt: new Date() })
    .where(eq(admissions.id, last.id));
  const { now, today } = await admittedNow(db, desk);
  expect(now).toBe(admitted.length);
  expect(today).toBe(admitted.filter(isToday).length + (isToday(last) ? 0 : 1));

  // Someone who came and left today did come in.
  const status = eq(admissions.id, last.id);
  await db.update(admissions).set({ status: 'discharged' }).where(status);
  expect(await admittedNow(db, desk)).toEqual({ now: now - 1, today });
  await db.update(admissions).set({ status: 'admitted' }).where(status);
});

test('the owner sees what everyone collected, and a desk its own money', async () => {
  const sums = new Map<Role, number>();
  for (const role of ['owner', 'front_desk', 'pharmacy', 'lab'] as const) {
    const actor = await actorOf(role);
    const { totals } = await dayEnd(db, actor, { date: istDate() });
    const collected = await collectedToday(db, actor);
    for (const { mode, paise } of collected) expect(totals[`${mode}Paise`]).toBe(paise);
    const sum = sumOf(collected);
    expect(sum).toBe(totals.totalPaise);
    expect(sum).toBeGreaterThan(0);
    sums.set(role, sum);
  }
  expect(sums.get('owner')).toBe(
    sums.get('front_desk')! + sums.get('pharmacy')! + sums.get('lab')!
  );
});

test('the days and the departments agree with "Collected today", also after a cancelled bill', async () => {
  const owner = await actorOf('owner');
  const read = async () => {
    const departments = await collectedByType(db, owner);
    const days = await collectionByDay(db, owner, 7);
    const today = sumOf(await collectedToday(db, owner));
    expect(days.at(-1)).toEqual({ date: istDate(), paise: today });
    expect(sumOf(departments)).toBe(today);
    return { today, departments: new Map(departments.map((d) => [d.type, d.paise])) };
  };
  const before = await read();

  const [bill] = await db
    .select()
    .from(bills)
    .where(and(eq(bills.type, 'opd'), eq(bills.status, 'issued'), gt(bills.paidPaise, 0)))
    .limit(1);
  const reason = 'Wrong patient chosen';
  await cancelBill(db, owner, { billId: bill!.id, reason, refundMode: 'cash' });

  const after = await read();
  const givenBack = bill!.paidPaise;
  expect(after.today).toBe(before.today - givenBack);
  expect(after.departments.get('opd')).toBe(before.departments.get('opd')! - givenBack);
  expect(after.departments.get('lab')).toBe(before.departments.get('lab'));
});

/** A payment on some bill of this type, or a deposit, taken at one moment. */
async function pay(
  at: string,
  amountPaise: number,
  { kind = 'payment', type }: { kind?: 'payment' | 'refund'; type?: BillType } = {}
) {
  const { id: receivedBy } = await actorOf('front_desk');
  const [target] = type
    ? await db
        .select({ billId: bills.id, patientId: bills.patientId })
        .from(bills)
        .where(eq(bills.type, type))
        .limit(1)
    : await db
        .select({ admissionId: admissions.id, patientId: admissions.patientId })
        .from(admissions)
        .limit(1);
  const requestId = crypto.randomUUID();
  await db.insert(payments).values({
    ...target!,
    ...{ receiptNo: requestId, requestId, kind, mode: 'cash', amountPaise, receivedBy },
    createdAt: new Date(at),
  });
}

/** Years before the demo clinic, so that only the payments of the test are counted. */
const setClock = (at: string) =>
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(at) });

test('each day in India has its own money, less refunds, and an empty day has none', async () => {
  const owner = await actorOf('owner');
  await pay('2020-03-06T23:59:59+05:30', 1_00); // the day before the first
  await pay('2020-03-07T00:00:00+05:30', 2_00);
  await pay('2020-03-09T12:00:00+05:30', 500_00);
  await pay('2020-03-09T18:00:00+05:30', 120_00, { kind: 'refund', type: 'opd' });
  await pay('2020-03-10T23:59:59+05:30', 3_00); // still 10 March in India
  await pay('2020-03-11T00:00:00+05:30', 4_00); // still 10 March in London
  setClock('2020-03-11T00:00:30+05:30');
  expect(await collectionByDay(db, owner, 5)).toEqual([
    { date: '2020-03-07', paise: 2_00 },
    { date: '2020-03-08', paise: 0 },
    { date: '2020-03-09', paise: 380_00 },
    { date: '2020-03-10', paise: 3_00 },
    { date: '2020-03-11', paise: 4_00 },
  ]);
});

test('the money of today by department: deposits are IPD, a refund can go below zero', async () => {
  const owner = await actorOf('owner');
  await pay('2020-05-04T23:59:59+05:30', 90_00, { type: 'opd' }); // yesterday
  await pay('2020-05-05T00:00:00+05:30', 1000_00);
  await pay('2020-05-05T10:00:00+05:30', 250_00, { type: 'ipd' });
  await pay('2020-05-05T10:00:00+05:30', 80_00, { type: 'pharmacy' });
  await pay('2020-05-05T11:00:00+05:30', 30_00, { type: 'pharmacy', kind: 'refund' });
  await pay('2020-05-05T11:00:00+05:30', 60_00, { type: 'lab', kind: 'refund' });
  setClock('2020-05-05T20:00:00+05:30');
  expect(await collectedByType(db, owner)).toEqual([
    { type: 'opd', paise: 0 },
    { type: 'ipd', paise: 1250_00 },
    { type: 'pharmacy', paise: 50_00 },
    { type: 'lab', paise: -60_00 },
  ]);
});

test('last week counts from the start of that day to the same time, for whoever may see it', async () => {
  const owner = await actorOf('owner');
  await pay('2020-06-02T23:59:59+05:30', 1_00); // the evening before
  await pay('2020-06-03T00:00:00+05:30', 500_00);
  await pay('2020-06-03T09:00:00+05:30', 80_00, { kind: 'refund', type: 'opd' });
  await pay('2020-06-03T11:00:00+05:30', 900_00, { type: 'lab' });
  await pay('2020-06-10T09:30:00+05:30', 7_00); // today

  setClock('2020-06-10T10:00:00+05:30');
  expect(await collectedByThisTimeLastWeek(db, owner)).toBe(420_00);
  // The front desk took all of it, and the lab nothing.
  expect(await collectedByThisTimeLastWeek(db, await actorOf('front_desk'))).toBe(420_00);
  expect(await collectedByThisTimeLastWeek(db, await actorOf('lab'))).toBe(0);
  await expect(collectedByThisTimeLastWeek(db, await actorOf('doctor'))).rejects.toThrow(
    ForbiddenError
  );

  setClock('2020-06-10T11:00:00+05:30');
  expect(await collectedByThisTimeLastWeek(db, owner)).toBe(1320_00);
});

test('only the owner sees the money of the whole clinic', async () => {
  for (const role of ['front_desk', 'pharmacy', 'lab'] as const) {
    const actor = await actorOf(role);
    await expect(collectionByDay(db, actor, 7)).rejects.toThrow(ForbiddenError);
    await expect(collectedByType(db, actor)).rejects.toThrow(ForbiddenError);
  }
});
