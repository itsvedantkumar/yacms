import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { POST } from '@/app/api/patients/search/route';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { istDate } from '@/domain/dates';
import { setDoctorAway } from '@/services/appointments';
import { createBill } from '@/services/bills';
import { dues, owedByPatient } from '@/services/patient-history';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAppointment,
  makeDoctor,
  makePatient,
  makeService,
  makeSitting,
} from '../helpers/fixtures';

const requireUser = vi.hoisted(() => vi.fn());
vi.mock('@/auth/session', () => ({ requireUser }));
const getDb = vi.hoisted(() => vi.fn());
vi.mock('@/db/client', () => ({ getDb }));

let testDb: TestDb;
let db: Db;
let desk: Actor;
let owing: number;
let paid: number;
let sitsToday: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  getDb.mockResolvedValue(db);
  desk = await makeActor(db, 'front_desk');
  const createdBy = desk.id;
  owing = (await makePatient(db, { name: 'Searchable Owing', createdBy })).id;
  paid = (await makePatient(db, { name: 'Searchable Paid', createdBy })).id;
  const { id: serviceId } = await makeService(db, { pricePaise: 10_000 });
  for (const [patientId, amountPaise] of [
    [owing, 4000],
    [paid, 10_000],
  ] as const) {
    await createBill(db, desk, {
      ...{ requestId: randomUUID(), type: 'opd', patientId, discountPaise: 0 },
      lines: [{ kind: 'service', serviceId, qty: 1 }],
      payments: [{ mode: 'cash', amountPaise }],
    });
  }
  const { id: doctorId } = await makeDoctor(db);
  sitsToday = doctorId;
  const { id: sittingId } = await makeSitting(db, { doctorId });
  const visit = { doctorId, sittingId, patientId: owing, createdBy };
  await makeAppointment(db, visit);
  await makeAppointment(db, { ...visit, status: 'cancelled' });
});
afterAll(() => testDb.close());

test('open bills and the fees of today are what a patient owes', async () => {
  const owed = await owedByPatient(db, desk, [owing, paid]);
  // 60 rupees of the bill and the fee of 500; the cancelled visit costs nothing.
  expect([...owed]).toEqual([[owing, 56_000]]);
});

test('the fee of a doctor who is away is not owed', async () => {
  const away = { doctorId: sitsToday, date: istDate() };
  await setDoctorAway(db, desk, { ...away, isAway: true });
  expect([...(await owedByPatient(db, desk, [owing]))]).toEqual([[owing, 6000]]);
  await setDoctorAway(db, desk, { ...away, isAway: false });
});

test('nothing is asked for someone who may not see what is pending', async () => {
  for (const role of ['pharmacy', 'lab', 'doctor'] as const) {
    const actor = await makeActor(db, role);
    expect((await owedByPatient(db, actor, [owing])).size).toBe(0);
    await expect(dues(db, actor, { before: '2030-01-01' })).rejects.toThrow();
  }
});

async function search(actor: Actor) {
  requireUser.mockResolvedValue(actor);
  const response = await POST(
    new Request('http://localhost/api/patients/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ q: 'Searchable' }),
    })
  );
  return { status: response.status, text: await response.text() };
}

test('the search sends amounts to the front desk only, and nothing to a doctor', async () => {
  const found = JSON.parse((await search(desk)).text) as { owedPaise: number }[];
  expect(found.map(({ owedPaise }) => owedPaise)).toEqual([56_000, 0]);

  for (const role of ['pharmacy', 'lab'] as const) {
    const { text } = await search(await makeActor(db, role));
    const seen = JSON.parse(text) as { owedPaise: number }[];
    expect(seen.map(({ owedPaise }) => owedPaise)).toEqual([0, 0]);
  }
  const refused = await search(await makeActor(db, 'doctor'));
  expect(refused.status).toBe(403);
  expect(refused.text).not.toContain('Searchable');
});
