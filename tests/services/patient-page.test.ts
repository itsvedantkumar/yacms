import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import PatientPage from '@/app/(app)/patients/[id]/page';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { bills, doctorLeaves } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { createBill } from '@/services/bills';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAdmission,
  makeAppointment,
  makeDoctor,
  makePatient,
  makeService,
  makeSitting,
} from '../helpers/fixtures';

const session = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock('@/auth/session', () => session);
const client = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@/db/client', () => client);
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  usePathname: () => '/',
}));

let testDb: TestDb;
let db: Db;
let front: Actor;
let lab: Actor;
let doctorId: number;
let sittingId: number;
let dressingId: number;
let testId: number;
let patientId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  client.getDb.mockResolvedValue(db);
  front = await makeActor(db, 'front_desk');
  lab = await makeActor(db, 'lab');
  dressingId = (await makeService(db)).id;
  testId = (await makeService(db, { dept: 'lab', pricePaise: 30_000 })).id;
});
beforeEach(async () => {
  doctorId = (await makeDoctor(db, { name: 'Dr Owed' })).id;
  sittingId = (await makeSitting(db, { doctorId })).id;
  patientId = (await makePatient(db, { createdBy: front.id })).id;
});
afterAll(() => testDb.close());

/** The words of the card with the money, and what its buttons are called. */
async function moneyFor(actor: Actor) {
  session.requireUser.mockResolvedValue(actor);
  const html = renderToStaticMarkup(
    await PatientPage({
      params: Promise.resolve({ id: String(patientId) }),
      searchParams: Promise.resolve({}),
    })
  );
  const card = html.split('aria-label="Money"')[1]!.split('</section>')[0]!;
  return {
    text: card
      .slice(card.indexOf('>') + 1)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    buttons: [...card.matchAll(/<button.*?data-button="(\w+)".*?>(.*?)<\/button>/g)].map(
      ([, look, words]) => `${look}: ${words}`
    ),
  };
}

/** Rs 500. */
const visitToday = () =>
  makeAppointment(db, {
    ...{ patientId, doctorId, sittingId, createdBy: front.id, tokenNo: 12 },
  });
/** Rs 100. */
const dressing = () =>
  createBill(db, front, {
    ...{ requestId: randomUUID(), type: 'opd', patientId, discountPaise: 0 },
    lines: [{ kind: 'service', serviceId: dressingId, qty: 1 }],
    payments: [],
  });
/** Rs 300. */
const bloodTest = () =>
  createBill(db, lab, {
    ...{ requestId: randomUUID(), type: 'lab', patientId, discountPaise: 0 },
    lines: [{ kind: 'lab_test', serviceId: testId }],
    payments: [],
  });

test('the fee of today is collected with the main button', async () => {
  await visitToday();
  const { text, buttons } = await moneyFor(front);
  expect(text).toContain('Not collected ₹500 Token 12 today, Dr Owed');
  expect(buttons).toEqual(['primary: Collect ₹500']);
});

test('several things owed are added up, and each has its own button', async () => {
  await visitToday();
  const { billNo } = await dressing();
  const test = await bloodTest();
  const { text, buttons } = await moneyFor(front);
  expect(text).toContain('Not collected ₹900');
  for (const part of ['Token 12 today', billNo, test.billNo]) {
    expect(text).toContain(part);
  }
  expect(buttons).toEqual(['soft: Collect', 'soft: Collect', 'soft: Collect']);
});

test('an unpaid bill is asked for however old it is', async () => {
  const { billId, billNo } = await dressing();
  await db
    .update(bills)
    .set({ createdAt: new Date('2026-01-05T10:00:00+05:30') })
    .where(eq(bills.id, billId));
  for (let i = 0; i < 6; i++) {
    await makeAppointment(db, {
      ...{ patientId, doctorId, sittingId, createdBy: front.id, status: 'cancelled' },
    });
    const { billId } = await dressing();
    await db.update(bills).set({ paidPaise: 10_000 }).where(eq(bills.id, billId));
  }
  expect((await moneyFor(front)).text).toContain(
    `Not collected ₹100 ${billNo} , 5 Jan 2026`
  );
});

test('no fee is asked for a cancelled visit, another day or a doctor who is away', async () => {
  const visit = { patientId, doctorId, sittingId, createdBy: front.id };
  await makeAppointment(db, { ...visit, status: 'cancelled' });
  await makeAppointment(db, { ...visit, date: '2026-01-05' });
  expect((await moneyFor(front)).text).toBe('All paid ₹0 Nothing to collect.');
  await visitToday();
  expect((await moneyFor(front)).buttons).toHaveLength(1);
  await db
    .insert(doctorLeaves)
    .values({ doctorId, date: istDate(), createdBy: front.id });
  expect(await moneyFor(front)).toEqual({
    text: 'All paid ₹0 Nothing to collect.',
    buttons: [],
  });
});

test('where only the owner takes money, the desk sees the amounts without a button', async () => {
  await visitToday();
  await dressing();
  const { text, buttons } = await moneyFor({ ...front, staffBilling: false });
  expect(text).toContain('Not collected ₹600');
  expect(buttons).toEqual([]);
});

test('the lab is told that it sees only its own bills', async () => {
  await visitToday();
  await dressing();
  expect((await moneyFor(lab)).text).toContain('All paid');
  await bloodTest();
  const { text, buttons } = await moneyFor(lab);
  expect(text).toMatch(/^Not collected ₹300 .*On lab bills only\.$/);
  expect(buttons).toEqual(['primary: Collect ₹300']);
});

test('money to give back is said beside what is owed and not taken off it', async () => {
  const over = await bloodTest();
  await db.update(bills).set({ paidPaise: 50_000 }).where(eq(bills.id, over.billId));
  expect((await moneyFor(front)).text).toContain(`Refund due ₹200 ${over.billNo}`);
  await dressing();
  const { text, buttons } = await moneyFor(front);
  expect(text).toContain('Not collected ₹100');
  expect(text).toMatch(/Refund due .* ₹200/);
  expect(buttons).toEqual(['primary: Collect ₹100']);
});

test('of an admitted patient it says that the stay is not in the amount', async () => {
  await makeAdmission(db, { patientId, doctorId, createdBy: front.id });
  const { text } = await moneyFor(front);
  expect(text).toContain('The current stay is billed at discharge');
  expect(text).not.toContain('Nothing to collect');
});
