import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Actor, Role } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { users } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ForbiddenError } from '@/domain/errors';
import { listAdmitted } from '@/services/admissions';
import { listOpd } from '@/services/appointments';
import {
  admittedNow,
  collectedToday,
  pendingPaise,
  visitsToday,
} from '@/services/home-numbers';
import { dues } from '@/services/patient-history';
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
  });
}, 60_000);
afterAll(() => testDb.close());

async function actorOf(role: Role): Promise<Actor> {
  const [user] = await db.select().from(users).where(eq(users.role, role));
  return { id: user!.id, role, name: user!.fullName };
}

test('each number is what the list behind it adds up to', async () => {
  const desk = await actorOf('front_desk');
  const visits = (await listOpd(db, desk, { date: istDate() }))
    .flatMap((doctor) => doctor.sittings)
    .flatMap((sitting) => sitting.visits)
    .filter((visit) => visit.status === 'booked');
  expect(await visitsToday(db, desk)).toEqual({
    booked: visits.length,
    notCollected: visits.filter((visit) => visit.bill === null).length,
  });
  expect(await admittedNow(db, desk)).toBe((await listAdmitted(db, desk)).length);
  const balances = (await dues(db, desk)).map((bill) => bill.balancePaise);
  expect(await pendingPaise(db, desk)).toBe(balances.reduce((a, b) => a + b));
});

test('the owner sees what everyone collected, and a desk its own money', async () => {
  const sums = new Map<Role, number>();
  for (const role of ['owner', 'front_desk', 'pharmacy', 'lab'] as const) {
    const actor = await actorOf(role);
    const { totals } = await dayEnd(db, actor, { date: istDate() });
    const collected = await collectedToday(db, actor);
    for (const { mode, paise } of collected) expect(totals[`${mode}Paise`]).toBe(paise);
    const sum = collected.reduce((total, { paise }) => total + paise, 0);
    expect(sum).toBe(totals.totalPaise);
    expect(sum).toBeGreaterThan(0);
    sums.set(role, sum);
  }
  expect(sums.get('owner')).toBe(
    sums.get('front_desk')! + sums.get('pharmacy')! + sums.get('lab')!
  );
});

test('a desk gets no numbers of lists it may not open', async () => {
  const pharmacy = await actorOf('pharmacy');
  await expect(visitsToday(db, pharmacy)).rejects.toThrow(ForbiddenError);
  await expect(pendingPaise(db, pharmacy)).rejects.toThrow(ForbiddenError);
});
