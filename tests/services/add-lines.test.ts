import { randomUUID } from 'node:crypto';
import { and, asc, eq, sum } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import { auditReason, auditSentence } from '@/app/(app)/reports/audit/sentence';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { auditLog, billItems, bills, payments, services } from '@/db/schema';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/errors';
import { istDate } from '@/domain/dates';
import { bookVisit } from '@/services/appointments';
import {
  addBillLines,
  type AddLinesInput,
  cancelBill,
  createBill,
  getBill,
  type LineInput,
  refundPayment,
} from '@/services/bills';
import { dues } from '@/services/patient-history';
import { auditTrail, dayEnd } from '@/services/reports';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeDoctor,
  makePatient,
  makeService,
  makeSitting,
  updateSettings,
} from '../helpers/fixtures';

/** More items on the bill of a visit after its fee is paid. */

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let injection: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  injection = (await makeService(db, { name: 'Injection' })).id;
});
afterAll(() => testDb.close());
beforeEach(() => {
  // Noon in India, so that no test runs across midnight.
  setClock('2026-12-23');
});
afterEach(() => {
  vi.useRealTimers();
});

function setClock(day: string) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${day}T12:00:00+05:30`) });
}

const newPatient = async () => (await makePatient(db, { createdBy: front.id })).id;

type Fee = NonNullable<Parameters<typeof bookVisit>[2]['fee']>;
/** The bill of a visit today: a consultation of ₹500, paid in cash. */
async function paidVisit(fee: Partial<Fee> = {}): Promise<number> {
  const { id: doctorId } = await makeDoctor(db);
  const { id: sittingId } = await makeSitting(db, { doctorId });
  const { billId } = await bookVisit(db, front, {
    ...{ patientId: await newPatient(), sittingId, date: istDate() },
    ...{ visitType: 'new', openedAt: new Date() },
    fee: {
      ...{ requestId: randomUUID(), lines: [], discountPaise: 0 },
      payments: [{ mode: 'cash', amountPaise: 50_000 }],
      ...fee,
    },
  });
  return billId!;
}

const typed = (amountPaise: number, description = 'Dressing') =>
  ({ kind: 'custom', description, amountPaise }) as const;
const ticked = (serviceId: number, qty = 1) =>
  ({ kind: 'service', serviceId, qty }) as const;
const add = (billId: number, change: Partial<AddLinesInput> = {}, actor = front) =>
  addBillLines(db, actor, {
    ...{ requestId: randomUUID(), billId, lines: [typed(25_000)], payments: [] },
    ...change,
  });

const itemsOf = (billId: number) =>
  db
    .select()
    .from(billItems)
    .where(eq(billItems.billId, billId))
    .orderBy(asc(billItems.lineNo));
/** All that an addition could change. */
const stateOf = async (billId: number) => ({
  bill: await db.select().from(bills).where(eq(bills.id, billId)),
  items: await itemsOf(billId),
  payments: await db.$count(payments, eq(payments.billId, billId)),
});

describe('adding items', () => {
  test('puts them on the same bill and takes what they cost', async () => {
    const billId = await paidVisit();
    const before = await getBill(db, front, billId);
    const result = await add(billId, {
      lines: [typed(2_500_00, ' Dressing '), ticked(injection, 2)],
      payments: [{ mode: 'upi', amountPaise: 2_700_00 }],
    });
    expect(result).toEqual({
      ...{ billId, billNo: before.bill.billNo },
      taken: [{ mode: 'upi', amountPaise: 2_700_00 }],
    });

    const { bill, items, payments: paid } = await getBill(db, front, billId);
    expect(bill).toMatchObject({
      ...{ billNo: before.bill.billNo, docTitle: before.bill.docTitle },
      ...{ totalPaise: 320_000, paidPaise: 320_000, balancePaise: 0 },
    });
    expect(items.map((item) => [item.lineNo, item.description, item.grossPaise])).toEqual(
      [
        [1, before.items[0]!.description, 50_000],
        [2, 'Dressing', 250_000],
        [3, 'Injection', 20_000],
      ]
    );
    expect(paid.map(({ mode, amountPaise }) => [mode, amountPaise])).toEqual([
      ['cash', 50_000],
      ['upi', 270_000],
    ]);
  });

  test('leaves what is not collected as the balance', async () => {
    const billId = await paidVisit();
    expect((await add(billId)).taken).toEqual([]);
    expect((await getBill(db, front, billId)).bill.balancePaise).toBe(25_000);
    expect((await dues(db, front)).map((row) => row.id)).toContain(billId);
  });

  test('leaves the discount on the lines it was given on', async () => {
    const billId = await paidVisit({
      ...{ discountPaise: 10_000, discountReason: 'Known to the family' },
      payments: [{ mode: 'cash', amountPaise: 40_000 }],
    });
    await add(billId, { lines: [typed(20_000)] });
    const { bill, items } = await getBill(db, front, billId);
    expect(items.map((item) => item.discountPaise)).toEqual([10_000, 0]);
    expect(bill).toMatchObject({ discountPaise: 10_000, totalPaise: 60_000 });
  });

  test('takes the price of a service from the price list of that moment', async () => {
    const { id } = await makeService(db, { pricePaise: 10_000 });
    const billId = await paidVisit();
    // What a tampered request could carry besides.
    const line = { ...ticked(id), pricePaise: 1, unitPricePaise: 1 };
    await add(billId, { lines: [line] });
    await db.update(services).set({ pricePaise: 15_000 }).where(eq(services.id, id));
    await add(billId, { lines: [line] });
    const added = (await itemsOf(billId)).slice(1);
    expect(added.map((item) => item.unitPricePaise)).toEqual([10_000, 15_000]);
  });

  test('keeps the sums of the bill equal to its lines and payments, and the old lines as they were', async () => {
    const billId = await paidVisit({
      ...{ discountPaise: 3_333, discountReason: 'Known to the family' },
      lines: [ticked(injection)],
    });
    const old = await itemsOf(billId);
    await add(billId, {
      lines: [typed(100_50), ticked(injection, 3)],
      payments: [{ mode: 'card', amountPaise: 20_000 }],
    });
    await refundPayment(db, owner, {
      ...{ requestId: randomUUID(), billId, mode: 'cash', amountPaise: 5_000 },
      reason: 'Took too much',
    });
    await add(billId, {
      lines: [typed(33_33)],
      payments: [{ mode: 'cash', amountPaise: 1_000 }],
    });

    const items = await itemsOf(billId);
    expect(items.slice(0, old.length)).toEqual(old);
    expect(items.map((item) => item.lineNo)).toEqual([1, 2, 3, 4, 5]);
    const [lines] = await db
      .select({
        subtotalPaise: sum(billItems.grossPaise).mapWith(Number),
        discountPaise: sum(billItems.discountPaise).mapWith(Number),
        taxablePaise: sum(billItems.taxablePaise).mapWith(Number),
        taxPaise: sum(billItems.taxPaise).mapWith(Number),
        amountPaise: sum(billItems.amountPaise).mapWith(Number),
      })
      .from(billItems)
      .where(eq(billItems.billId, billId));
    const { amountPaise, ...sums } = lines!;
    const { bill, payments: entries } = await getBill(db, front, billId);
    expect(bill).toMatchObject(sums);
    expect(bill.totalPaise - bill.roundOffPaise).toBe(amountPaise);
    expect(bill.totalPaise % 100).toBe(0);
    expect(bill.paidPaise).toBe(
      entries.reduce(
        (paid, { kind, amountPaise }) =>
          kind === 'payment' ? paid + amountPaise : paid - amountPaise,
        0
      )
    );
  });

  test('shows the day of a line that came on a later day than the bill', async () => {
    const billId = await paidVisit();
    await add(billId);
    setClock('2026-12-24');
    await add(billId);
    const { items } = await getBill(db, front, billId);
    expect(items.map((item) => item.date)).toEqual([null, null, '2026-12-24']);
  });

  test('counts in the value of the day of the bill, and the money on its own day', async () => {
    // A day of its own: this counts all bills of the day.
    setClock('2026-11-03');
    const billId = await paidVisit();
    setClock('2026-11-04');
    await add(billId, { payments: [{ mode: 'upi', amountPaise: 25_000 }] });

    const first = await dayEnd(db, owner, { date: '2026-11-03' });
    const second = await dayEnd(db, owner, { date: '2026-11-04' });
    const opd = { type: 'opd', count: 1, totalPaise: 75_000 };
    expect(first.departments).toMatchObject([opd]);
    expect(first.totals.totalPaise).toBe(50_000);
    expect(second.departments).toEqual([]);
    expect(second.totals).toMatchObject({ upiPaise: 25_000, totalPaise: 25_000 });
  });

  test('is in the log once, with amounts only, and without the reason of a later cancellation', async () => {
    const billId = await paidVisit();
    await add(billId, { payments: [{ mode: 'cash', amountPaise: 10_000 }] });
    const entries = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'bill.add_items'), eq(auditLog.entityId, billId)));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ userId: front.id, entity: 'bill' });
    expect(entries[0]!.detail).toEqual({
      ...{ type: 'opd', addedPaise: 25_000, totalPaise: 75_000, paidPaise: 10_000 },
    });

    await cancelBill(db, owner, { billId, reason: 'Wrong patient', refundMode: 'cash' });
    const { billNo } = (await getBill(db, owner, billId)).bill;
    const trail = await auditTrail(db, owner, { page: 1 });
    const entry = trail.entries.find(({ id }) => id === entries[0]!.id)!;
    expect(auditSentence(entry)).toBe(
      `Added items of ₹250 to bill ${billNo}, now ₹750, ₹100 paid`
    );
    expect(auditReason(entry)).toBeNull();
  });
});

describe('the same form sent again', () => {
  test('adds the items and the money once', async () => {
    const billId = await paidVisit();
    const form = {
      requestId: randomUUID(),
      payments: [{ mode: 'cash' as const, amountPaise: 25_000 }],
    };
    const results = await Promise.all([add(billId, form), add(billId, form)]);
    expect(results.filter(({ taken }) => taken === null)).toHaveLength(1);
    const { bill, items, payments: paid } = await getBill(db, front, billId);
    expect(bill).toMatchObject({ totalPaise: 75_000, paidPaise: 75_000 });
    expect([items.length, paid.length]).toEqual([2, 2]);
  });

  test('is refused for another bill', async () => {
    const requestId = randomUUID();
    await add(await paidVisit(), { requestId });
    const other = await paidVisit();
    const before = await stateOf(other);
    await expect(add(other, { requestId })).rejects.toThrow(
      new ConflictError('This form was already used. Open a new one and try again.')
    );
    expect(await stateOf(other)).toEqual(before);
  });
});

describe('refused, with the bill as it was', () => {
  async function expectRefused(
    billId: number,
    change: Partial<AddLinesInput>,
    type: new (...args: never[]) => Error,
    message: string,
    actor = front
  ) {
    const before = await stateOf(billId);
    const error = await add(billId, change, actor).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(type);
    expect((error as Error).message).toContain(message);
    expect(await stateOf(billId)).toEqual(before);
  }

  test('a cancelled bill', async () => {
    const billId = await paidVisit();
    await cancelBill(db, owner, { billId, reason: 'Mistake', refundMode: 'cash' });
    await expectRefused(billId, {}, ConflictError, 'This bill is cancelled.');
  });

  test('a bill that is not of an OPD visit', async () => {
    const test = await makeService(db, { dept: 'lab' });
    const make = async (type: 'opd' | 'lab', line: LineInput) =>
      createBill(db, owner, {
        ...{ requestId: randomUUID(), type, patientId: await newPatient() },
        ...{ lines: [line], discountPaise: 0, payments: [] },
      });
    for (const { billId } of [
      await make('lab', { kind: 'lab_test', serviceId: test.id }),
      await make('opd', typed(10_000)),
    ]) {
      await expectRefused(
        ...[billId, {}, ConflictError],
        'Items can be added only to the bill of an OPD visit.'
      );
    }
  });

  test('a bill that does not exist', async () => {
    await expect(add(999_999)).rejects.toThrow(new NotFoundError('Bill not found.'));
  });

  test('from the 8th day after the visit, not on the 7th', async () => {
    const billId = await paidVisit();
    setClock('2026-12-30');
    await add(billId);
    setClock('2026-12-31');
    await expectRefused(
      ...[billId, {}, ConflictError],
      'Items can be added until 7 days after it. Make a bill without a visit.'
    );
  });

  test.each<[string, LineInput[], string]>([
    ['no line', [], 'Add at least one item to the bill.'],
    [
      'a consultation',
      [{ kind: 'consultation', doctorId: 1, visitType: 'new' }],
      'This item cannot be put on this kind of bill.',
    ],
    [
      'a lab test',
      [{ kind: 'lab_test', serviceId: 1 }],
      'This item cannot be put on this kind of bill.',
    ],
    ['an item without text', [typed(100, ' ')], 'Write what the other item is.'],
    ['an item for nothing', [typed(0)], 'Enter an amount above zero'],
    ['an item below zero', [typed(-100)], 'Enter an amount above zero'],
    ['a quantity of 0', [ticked(1, 0)], 'Enter a quantity from 1 to 9999.'],
    ['a quantity of 10000', [ticked(1, 10_000)], 'Enter a quantity from 1 to 9999.'],
  ])('%s', async (_, lines, message) => {
    const sent = lines as AddLinesInput['lines'];
    await expectRefused(await paidVisit(), { lines: sent }, ValidationError, message);
  });

  test('a service that is not on the OPD price list', async () => {
    const room = await makeService(db, { dept: 'ipd' });
    const old = await makeService(db, { isActive: false });
    for (const { id } of [room, old]) {
      await expectRefused(
        ...[await paidVisit(), { lines: [ticked(id)] }, NotFoundError],
        'no longer on the price list'
      );
    }
  });

  test('a payment above the new balance, or of nothing', async () => {
    const billId = await paidVisit();
    const pay = (amountPaise: number) => ({
      payments: [{ mode: 'upi' as const, amountPaise }],
    });
    await expectRefused(
      ...[billId, pay(25_100), ValidationError],
      'Amount is more than the balance due (₹250).'
    );
    await expectRefused(billId, pay(0), ValidationError, 'Enter an amount above zero.');
  });

  test('cash that brings this bill to the legal limit, also over two days', async () => {
    const billId = await paidVisit();
    setClock('2026-12-24');
    const cash = (amountPaise: number): Partial<AddLinesInput> => ({
      lines: [typed(amountPaise)],
      payments: [{ mode: 'cash', amountPaise }],
    });
    await expectRefused(billId, cash(1_99_500_00), ValidationError, 'Cash of ₹2,00,000');
    await add(billId, cash(1_99_499_00));
  });

  test.each(['lab', 'pharmacy', 'doctor'] as const)('a %s login', async (role) => {
    const actor = await makeActor(db, role);
    await expectRefused(await paidVisit(), {}, ForbiddenError, '', actor);
  });
});

describe('on a bill with GST', () => {
  beforeEach(() => updateSettings(db, { clinicGstin: '29ABCDE1234F1Z5' }));
  afterEach(() => updateSettings(db, { clinicGstin: null }));

  test('a service that carries GST is refused; other items leave the tax as it is', async () => {
    const taxed = await makeService(db, { name: 'Peel', gstRateBp: 1800 });
    const billId = await paidVisit({ lines: [ticked(taxed.id)] });
    const before = await stateOf(billId);
    const [{ taxPaise, docTitle }] = before.bill as [(typeof before.bill)[number]];
    expect(taxPaise).toBeGreaterThan(0);

    await expect(
      add(billId, { lines: [typed(25_000), ticked(taxed.id)] })
    ).rejects.toThrow(
      new ValidationError(
        'Peel carries GST, so it cannot be added to a bill that is already made. Make a bill without a visit for it.',
        'lines'
      )
    );
    expect(await stateOf(billId)).toEqual(before);

    await add(billId, { lines: [typed(25_000), ticked(injection)] });
    const { bill } = await getBill(db, front, billId);
    expect(bill).toMatchObject({ taxPaise, docTitle, totalPaise: 95_000 });
  });

  test('a bill made before the clinic had a GST number stays without tax', async () => {
    await updateSettings(db, { clinicGstin: null });
    const billId = await paidVisit();
    await updateSettings(db, { clinicGstin: '29ABCDE1234F1Z5' });
    const service = await makeService(db, { gstRateBp: 1800 });
    await add(billId, { lines: [ticked(service.id)] });
    const { bill, items } = await getBill(db, front, billId);
    expect(bill).toMatchObject({ taxPaise: 0, docTitle: 'Bill cum Receipt' });
    expect(items[1]).toMatchObject({ gstRateBp: 0, taxPaise: 0 });
  });
});

// PGlite has one connection, so it cannot show a race.
test.runIf(process.env.TEST_DATABASE_URL)(
  '10 additions at once all land, each line with a number of its own',
  async () => {
    const billId = await paidVisit();
    await Promise.all(
      Array.from({ length: 10 }, () => add(billId, { lines: [ticked(injection)] }))
    );
    const { bill, items } = await getBill(db, front, billId);
    expect(items.map((item) => item.lineNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(bill.totalPaise).toBe(150_000);
  }
);
