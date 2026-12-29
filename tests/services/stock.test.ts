import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sum } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { auditLog, bills, medicineBatches, medicines, stockMovements } from '@/db/schema';
import { computeBill } from '@/domain/billing';
import { istDate } from '@/domain/dates';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/errors';
import {
  countUnits,
  formatExpiry,
  inPacks,
  nextPackSize,
  parseExpiry,
  parseMfgMonth,
  splitAcrossBatches,
} from '@/domain/stock';
import { cancelBill, getBill } from '@/services/bills';
import {
  addMedicineWithStock,
  adjustStock,
  type Delivery,
  type DeliveryRow,
  expiringSoon,
  getDelivery,
  getDeliveryMedicine,
  getMedicine,
  h1Register,
  listMedicines,
  listSuppliers,
  lookUpMedicines,
  lowStock,
  type MedicineInput,
  receiveStock,
  saleTaxRules,
  saveMedicine,
  searchDeliveryMedicines,
  searchMedicines,
  type SaleInput,
  sellMedicines,
  setBatchMfgDate,
} from '@/services/stock';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAdmission,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makePhoto,
  updateSettings,
} from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let owner: Actor;
let pharm: Actor;
let patientId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  pharm = await makeActor(db, 'pharmacy');
  patientId = (await makePatient(db, { createdBy: owner.id })).id;
});
afterEach(async () => {
  vi.useRealTimers();
  await updateSettings(db, { pharmacyGstin: null });
});
afterAll(() => testDb.close());

const inDays = (days: number) => istDate(new Date(Date.now() + days * 86_400_000));
const NEW_MEDICINE = {
  unit: 'tablet',
  reorderLevel: 0,
  gstRateBp: 500,
  hsn: '3004',
  scheduleH1: false,
  isActive: true,
} satisfies Partial<MedicineInput>;
const tenPacksOf15 = (medicineId: number): DeliveryRow => ({
  medicineId,
  batchNo: 'AB-1',
  mfgDate: null,
  expiry: '2099-02-28',
  packSize: 15,
  packMrpPaise: 9_000,
  packs: 10,
});

/** From a newly opened form, unless `requestId` says which one. */
const deliver = (delivery: Partial<Delivery> & Pick<Delivery, 'rows'>) =>
  receiveStock(db, pharm, { requestId: randomUUID(), ...delivery });
/** A delivery of one medicine. */
const receive = async (row: DeliveryRow) => (await deliver({ rows: [row] }))[0]!;

const stockOf = async (medicineId: number) =>
  (await getMedicine(db, pharm, medicineId)).batches.reduce(
    (total, batch) => total + batch.qtyOnHand,
    0
  );

type Sale = Partial<SaleInput> & Pick<SaleInput, 'lines'>;
const sell = (sale: Sale) =>
  sellMedicines(db, pharm, {
    requestId: randomUUID(),
    patientId,
    discountPaise: 0,
    payments: [],
    expectedTotalPaise: 0,
    ...sale,
  });
type Correction = Parameters<typeof adjustStock>[2];
const adjust = (correction: Omit<Correction, 'requestId'> & { requestId?: string }) =>
  adjustStock(db, pharm, { requestId: randomUUID(), ...correction });
/** Sells at whatever the total turns out to be, and returns the bill. */
async function sold(sale: Sale) {
  const result = await sell({
    ...sale,
    expectedTotalPaise: await shownTotal(sale.lines),
  });
  return getBill(db, pharm, (result as { billId: number }).billId);
}

/** What the sale form works out from the search results. */
async function shownTotal(lines: SaleInput['lines'], discountPaise = 0, taxed = false) {
  const parts = [];
  for (const { medicineId, qty } of lines) {
    const { medicine } = await getMedicine(db, pharm, medicineId);
    const found = await searchMedicines(db, pharm, medicine.name);
    const { batches, gstRateBp } = found.find(({ id }) => id === medicineId)!;
    parts.push(
      ...splitAcrossBatches(batches, qty).map(({ grossPaise }) => ({
        grossPaise,
        gstRateBp,
        discountable: true,
      }))
    );
  }
  return computeBill(parts, discountPaise, taxed).totalPaise;
}

describe('expiry dates', () => {
  test.each([
    ['02/27', '2027-02-28'],
    ['2/2028', '2028-02-29'],
    ['1227', '2027-12-31'],
    [' 04-30 ', '2030-04-30'],
  ])('%s is the last day of the month, %s', (typed, day) => {
    expect(parseExpiry(typed)).toBe(day);
  });

  test.each(['', '13/27', '00/27', '27', '02/271', 'Feb 27'])('%s is refused', (typed) =>
    expect(() => parseExpiry(typed)).toThrow('Enter the month and year, like 02/2027.')
  );

  test('shows as on the pack', () => expect(formatExpiry('2027-02-28')).toBe('02/2027'));
});

describe('manufacturing dates', () => {
  test.each([
    ['02/25', '2025-02-01'],
    ['2/2025', '2025-02-01'],
    ['1224', '2024-12-01'],
    [' 04-26 ', '2026-04-01'],
  ])('%s is the first day of the month, %s', (typed, day) => {
    expect(parseMfgMonth(typed)).toBe(day);
    expect(formatExpiry(parseMfgMonth(typed))).toBe(
      `${day.slice(5, 7)}/${day.slice(0, 4)}`
    );
  });

  test.each(['', '13/25', '00/25', '25', '02/251', '02/0225', 'Feb 25'])(
    '%s is refused',
    (typed) => {
      const error = {
        field: 'mfgDate',
        message: 'Enter the month and year, like 02/2025.',
      };
      expect(() => parseMfgMonth(typed)).toThrow(expect.objectContaining(error));
    }
  );
});

test('units are counted in words', () => {
  expect(countUnits(1, 'tablet')).toBe('1 tablet');
  expect(countUnits(150_000, 'tablet')).toBe('1,50,000 tablets');
  expect(countUnits(50, 'ml')).toBe('50 ml');
});

describe('adding stock and selling it', () => {
  test('10 packs of 15 are 150 units, and a sale of 20 leaves 130', async () => {
    const { id: medicineId } = await makeMedicine(db);
    expect(await receive(tenPacksOf15(medicineId))).toMatchObject({ units: 150 });
    expect(await stockOf(medicineId)).toBe(150);

    const { items, bill } = await sold({ lines: [{ medicineId, qty: 20 }] });
    expect(await stockOf(medicineId)).toBe(130);
    expect(items).toMatchObject([
      { batchNo: 'AB-1', expiry: '2099-02-28', qty: 20, grossPaise: 12_000 },
    ]);
    expect(bill.totalPaise).toBe(12_000);
  });

  test('more of the same batch is added to it, unless the pack differs', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const batch = tenPacksOf15(medicineId);
    const first = await receive(batch);
    const again = await receive({ ...batch, batchNo: ' ab-1 ', packs: 2 });
    expect(again).toMatchObject({ batchId: first.batchId, units: 30 });
    expect(await stockOf(medicineId)).toBe(180);

    for (const [field, wrong] of [
      ['expiry', { expiry: '2098-02-28' }],
      ['packSize', { packSize: 10 }],
      ['packMrp', { packMrpPaise: 9_500 }],
    ] as const) {
      await expect(receive({ ...batch, ...wrong })).rejects.toMatchObject({
        field: `rows.0.${field}`,
        message: expect.stringContaining('AB-1 is already in stock'),
      });
    }
    expect(await stockOf(medicineId)).toBe(180);
    const movements = await db
      .select({ kind: stockMovements.kind, qtyDelta: stockMovements.qtyDelta })
      .from(stockMovements)
      .where(eq(stockMovements.batchId, first.batchId))
      .orderBy(asc(stockMovements.id));
    expect(movements).toEqual([
      { kind: 'stock_in', qtyDelta: 150 },
      { kind: 'stock_in', qtyDelta: 30 },
    ]);
  });

  test.each([
    ['batchNo', { batchNo: ' ' }],
    ['expiry', { expiry: '2020-01-31' }],
    ['packSize', { packSize: 0 }],
    ['packMrp', { packMrpPaise: 0 }],
    ['packs', { packs: 0 }],
    ['packs', { packs: 1.5 }],
    ['packs', { packs: 900_000 }],
  ])('a wrong %s is refused', async (field, wrong) => {
    const { id } = await makeMedicine(db);
    await expect(receive({ ...tenPacksOf15(id), ...wrong })).rejects.toMatchObject({
      name: 'ValidationError',
      field: `rows.0.${field}`,
    });
    expect(await stockOf(id)).toBe(0);
  });

  test('a manufacturing date after this month or after the expiry is refused', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const batch = tenPacksOf15(medicineId);
    // Already January in India, still December in London.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T00:01:00+05:30') });
    const refused = { name: 'ValidationError', field: 'rows.0.mfgDate' };
    await expect(receive({ ...batch, mfgDate: '2027-02-01' })).rejects.toMatchObject({
      ...refused,
      message: 'The manufacturing date is in the future.',
    });
    await expect(receive({ ...batch, mfgDate: '2099-03-01' })).rejects.toMatchObject({
      ...refused,
      message: 'The manufacturing date is after the expiry.',
    });
    expect(await stockOf(medicineId)).toBe(0);

    await receive({ ...batch, mfgDate: '2027-01-01', expiry: '2027-01-31' });
    const { batches } = await getMedicine(db, pharm, medicineId);
    expect(batches).toMatchObject([{ mfgDate: '2027-01-01', expiry: '2027-01-31' }]);
  });

  test('more of a batch adds a missing manufacturing date, and never changes one', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const batch = tenPacksOf15(medicineId);
    const mfgDateOf = async () =>
      (await getMedicine(db, pharm, medicineId)).batches.map(({ mfgDate }) => mfgDate);
    await receive(batch);
    expect(await mfgDateOf()).toEqual([null]);
    await receive({ ...batch, mfgDate: '2025-02-01' });
    expect(await mfgDateOf()).toEqual(['2025-02-01']);
    await receive({ ...batch, mfgDate: '2025-02-01' });
    await receive(batch);
    expect(await mfgDateOf()).toEqual(['2025-02-01']);

    await expect(receive({ ...batch, mfgDate: '2025-03-01' })).rejects.toMatchObject({
      field: 'rows.0.mfgDate',
      message:
        'Batch AB-1 is already in stock with manufacturing date 02/2025. Check the pack.',
    });
    expect(await mfgDateOf()).toEqual(['2025-02-01']);
    expect(await stockOf(medicineId)).toBe(4 * 150);
  });

  test('a batch number used again years later is refused by its expiry', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const old = { batchNo: 'AB-1', expiry: '2024-06-30', mfgDate: null };
    await makeBatch(db, { medicineId, createdBy: owner.id, ...old });
    await expect(
      receive({ ...tenPacksOf15(medicineId), mfgDate: '2025-02-01' })
    ).rejects.toMatchObject({
      field: 'rows.0.expiry',
      message: expect.stringContaining('already in stock with expiry 06/2024'),
    });
  });

  test('stock sells on the last day of its expiry month, not on the next', async () => {
    const { id: medicineId } = await makeMedicine(db);
    await receive({ ...tenPacksOf15(medicineId), expiry: parseExpiry('02/27') });
    const lines = [{ medicineId, qty: 1 }];

    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-28T23:59:00+05:30') });
    await sold({ lines });
    expect(await stockOf(medicineId)).toBe(149);

    vi.setSystemTime(new Date('2027-03-01T00:01:00+05:30'));
    await expect(sell({ lines })).rejects.toThrow('Only 0 tablet');
    expect(await stockOf(medicineId)).toBe(149);
  });

  test('a Schedule H1 medicine needs a prescriber', async () => {
    const { id: medicineId } = await makeMedicine(db, { scheduleH1: true });
    await makeBatch(db, { medicineId, createdBy: owner.id });
    const lines = [{ medicineId, qty: 5 }];
    await expect(
      sell({ lines, expectedTotalPaise: 5_000, prescriberName: '  ' })
    ).rejects.toMatchObject({
      field: 'prescriberName',
      message: expect.stringContaining('or type the name and address'),
    });
    expect(await stockOf(medicineId)).toBe(100);
  });
});

describe('a delivery', () => {
  test('brings in every row under one supplier, also two batches of one medicine', async () => {
    const one = await makeMedicine(db);
    const two = await makeMedicine(db);
    const added = await deliver({
      supplier: ' City Drug House ',
      rows: [
        { ...tenPacksOf15(two.id), packs: 1 },
        tenPacksOf15(one.id),
        { ...tenPacksOf15(one.id), batchNo: 'AB-2', packs: 2 },
      ],
    });
    expect(added.map((row) => [row.medicineName, row.batchNo, row.units])).toEqual([
      [two.name, 'AB-1', 15],
      [one.name, 'AB-1', 150],
      [one.name, 'AB-2', 30],
    ]);
    const { batches } = await getMedicine(db, pharm, one.id);
    expect(batches).toMatchObject([
      { batchNo: 'AB-1', qtyOnHand: 150, supplier: 'City Drug House' },
      { batchNo: 'AB-2', qtyOnHand: 30, supplier: 'City Drug House' },
    ]);
    expect(await listSuppliers(db, pharm)).toEqual(['City Drug House']);
  });

  test('sent again after a lost answer is saved once and gives the first result', async () => {
    const { id } = await makeMedicine(db);
    const batch = tenPacksOf15(id);
    // One batch in three rows, two of them equal, as in three boxes of it.
    const box = { ...batch, packs: 1 };
    const rows = [{ ...batch, batchNo: 'ab-2' }, box, batch, box];
    const requestId = randomUUID();
    const first = await deliver({ requestId, rows });
    await sold({ lines: [{ medicineId: id, qty: 5 }] });
    expect(await deliver({ requestId, rows })).toEqual(first);
    expect(await stockOf(id)).toBe(330 - 5);

    await deliver({ rows });
    expect(await stockOf(id)).toBe(2 * 330 - 5);
  });

  test('is in the audit log with the units and MRP of every batch, once', async () => {
    const { id } = await makeMedicine(db);
    const cheap = {
      ...{ ...tenPacksOf15(id), batchNo: 'ab-2', packs: 2, packMrpPaise: 100 },
      mfgDate: '2025-02-01',
    };
    const delivery = { requestId: randomUUID(), rows: [tenPacksOf15(id), cheap] };
    const [first, second] = await deliver(delivery);
    await deliver(delivery);
    await expect(deliver({ rows: [{ ...cheap, packMrpPaise: 200 }] })).rejects.toThrow(
      ValidationError
    );
    const { batches } = await getMedicine(db, pharm, id);
    const entries = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, 'stock.receive'),
          inArray(
            auditLog.entityId,
            batches.map((batch) => batch.id)
          )
        )
      )
      .orderBy(asc(auditLog.entityId));
    const entry = { userId: pharm.id, entity: 'batch' };
    expect(entries).toMatchObject([
      {
        ...{ ...entry, entityId: first!.batchId },
        detail: {
          ...{ batchNo: 'AB-1', units: 150, packSize: 15, packMrpPaise: 9_000 },
          mfgDate: null,
        },
      },
      {
        ...{ ...entry, entityId: second!.batchId },
        detail: {
          ...{ batchNo: 'AB-2', units: 30, packSize: 15, packMrpPaise: 100 },
          mfgDate: '2025-02-01',
        },
      },
    ]);
  });

  test('changed after it was saved is refused, not taken for the saved one', async () => {
    const { id } = await makeMedicine(db);
    const batch = tenPacksOf15(id);
    const other = tenPacksOf15((await makeMedicine(db)).id);
    const requestId = randomUUID();
    await deliver({ requestId, rows: [batch] });
    for (const rows of [
      [{ ...batch, packs: 11 }],
      [batch, { ...batch, batchNo: 'AB-2' }],
      [other],
    ]) {
      await expect(deliver({ requestId, rows })).rejects.toThrow(ConflictError);
    }
    expect(await stockOf(id)).toBe(150);
    expect(await stockOf(other.medicineId)).toBe(0);
  });

  test('with one wrong row saves nothing and names the row', async () => {
    const { id } = await makeMedicine(db);
    const good = tenPacksOf15(id);
    const rows = [good, { ...good, batchNo: 'OLD', expiry: '2020-01-31' }];
    await expect(deliver({ rows })).rejects.toMatchObject({
      field: 'rows.1.expiry',
    });
    expect(await stockOf(id)).toBe(0);
    await expect(deliver({ rows: [] })).rejects.toMatchObject({
      field: 'rows',
    });
  });

  test('finds medicines with the pack and price that came in last', async () => {
    const { id, name } = await makeMedicine(db, { name: 'Lastpack 10' });
    await makeMedicine(db, { name: 'Lastpack old', isActive: false });
    expect(await getDeliveryMedicine(db, pharm, id)).toMatchObject({ lastBatch: null });

    const batch = { medicineId: id, createdBy: owner.id };
    await makeBatch(db, { ...batch, packSize: 10 });
    // Sold out and expired, but still the last one bought.
    const last = { packSize: 15, packMrpPaise: 4_250, supplier: 'Acme' };
    await makeBatch(db, { ...batch, ...last, expiry: inDays(-1), qtyOnHand: 0 });
    expect(await searchDeliveryMedicines(db, pharm, 'lastpack')).toEqual([
      { id, name, manufacturer: 'Test Pharma', unit: 'tablet', lastBatch: last },
    ]);
  });
});

describe('packs beside units', () => {
  const batch = (packSize: number, qtyOnHand: number) => ({
    ...{ packSize, qtyOnHand },
    packMrpPaise: 1_000,
  });
  test.each([
    ['20 of one batch', [batch(10, 50)], 20, '2 packs of 10'],
    ['a pack and some', [batch(10, 50)], 11, '1 pack of 10 + 1 tablet'],
    ['less than a pack', [batch(10, 50)], 9, ''],
    ['single bottles', [batch(1, 50)], 3, ''],
    [
      'two sizes',
      [batch(3, 3), batch(7, 50)],
      11,
      '1 pack of 3 + 1 pack of 7 + 1 tablet',
    ],
    ['one size in two batches', [batch(10, 10), batch(10, 50)], 20, '2 packs of 10'],
  ])('%s', (_, batches, qty, text) => {
    expect(inPacks(splitAcrossBatches(batches, qty), 'tablet')).toBe(text);
  });

  test('one more pack is of the batch that is sold next', () => {
    const batches = [batch(3, 3), batch(7, 14)];
    expect([0, 2, 3, 16, 17].map((qty) => nextPackSize(batches, qty))).toEqual([
      3, 3, 7, 7, 7,
    ]);
  });
});

describe('the total on the sale form', () => {
  test('is the total of the bill, across batches, with discount and GST', async () => {
    await updateSettings(db, { pharmacyGstin: '29ABCDE1234F1Z5' });
    const createdBy = owner.id;
    const one = await makeMedicine(db);
    const two = await makeMedicine(db, { gstRateBp: 1800 });
    const odd = { medicineId: one.id, createdBy, packSize: 3 };
    await makeBatch(db, {
      ...odd,
      expiry: '2098-02-28',
      qtyOnHand: 7,
      packMrpPaise: 1_000,
    });
    await makeBatch(db, {
      ...odd,
      expiry: '2097-02-28',
      qtyOnHand: 4,
      packMrpPaise: 1_111,
    });
    await makeBatch(db, {
      medicineId: two.id,
      createdBy,
      packSize: 7,
      packMrpPaise: 9_999,
    });
    const lines = [
      { medicineId: one.id, qty: 9 },
      { medicineId: two.id, qty: 13 },
    ];
    // 4 of the batch expiring first, 5 of the other, 13 of the second medicine.
    const gross = 1_481 + 1_667 + 18_570;
    const { taxed } = await saleTaxRules(db, pharm);
    const expectedTotalPaise = await shownTotal(lines, 777, taxed);
    expect(expectedTotalPaise).toBe(Math.round((gross - 777) / 100) * 100);

    const sale = { lines, discountPaise: 777, discountReason: 'Regular' };
    const result = await sell({ ...sale, expectedTotalPaise });
    const { bill } = await getBill(db, pharm, (result as { billId: number }).billId);
    expect(bill).toMatchObject({ totalPaise: expectedTotalPaise, taxed: true });
    expect(bill.taxPaise).toBeGreaterThan(0);
  });

  test('when it is out of date nothing is saved and the new stock comes back', async () => {
    const { id: medicineId, name } = await makeMedicine(db);
    const batch = { medicineId, createdBy: owner.id };
    await makeBatch(db, { ...batch, expiry: '2097-01-31', qtyOnHand: 5 });
    await makeBatch(db, { ...batch, expiry: '2098-01-31', packMrpPaise: 20_000 });
    const lines = [{ medicineId, qty: 5 }];
    const expectedTotalPaise = await shownTotal(lines);
    expect(expectedTotalPaise).toBe(5_000);
    await sold({ lines: [{ medicineId, qty: 3 }] });
    const billCount = await db.$count(bills);

    const result = await sell({ lines, expectedTotalPaise });
    expect(result.changed).toEqual(await searchMedicines(db, pharm, name));
    expect(result.changed![0]!.batches.map((b) => b.qtyOnHand)).toEqual([2, 100]);
    expect(await db.$count(bills)).toBe(billCount);
    expect(await stockOf(medicineId)).toBe(102);
  });

  test('knows when a sale is taxed', async () => {
    const none = { taxed: false, taxedOnIpdAccount: false };
    expect(await saleTaxRules(db, pharm)).toEqual(none);
    await updateSettings(db, { pharmacyGstin: '29ABCDE1234F1Z5' });
    expect(await saleTaxRules(db, pharm)).toEqual({ ...none, taxed: true });
    await updateSettings(db, { ipdMedicinesExempt: false });
    expect(await saleTaxRules(db, pharm)).toEqual({
      taxed: true,
      taxedOnIpdAccount: true,
    });
    await updateSettings(db, { ipdMedicinesExempt: true });
  });
});

test('a sale goes on the IPD account of an admitted patient', async () => {
  const doctorId = (await makeDoctor(db)).id;
  const inPatient = await makePatient(db, { createdBy: owner.id });
  const admission = { patientId: inPatient.id, doctorId, createdBy: owner.id };
  const { id: admissionId } = await makeAdmission(db, admission);
  const { id: medicineId } = await makeMedicine(db);
  await makeBatch(db, { medicineId, createdBy: owner.id });
  const lines = [{ medicineId, qty: 10 }];
  const { bill } = await sold({ patientId: inPatient.id, onIpdAccount: true, lines });
  expect(bill).toMatchObject({ onIpdAccount: true, admissionId, balancePaise: 0 });
});

test('the search finds part of a name, with sellable stock only', async () => {
  const createdBy = owner.id;
  const ends = await makeMedicine(db, { name: 'Zed Amoxyl 100%' });
  const starts = await makeMedicine(db, { name: 'AMOXYL 250' });
  await makeMedicine(db, { name: 'Amoxyl old', isActive: false });
  const batch = { medicineId: starts.id, createdBy };
  await makeBatch(db, { ...batch, expiry: inDays(-1) });
  await makeBatch(db, { ...batch, qtyOnHand: 0 });
  const later = await makeBatch(db, batch);
  const today = await makeBatch(db, { ...batch, expiry: istDate() });

  const found = await searchMedicines(db, pharm, ' amoxyl ');
  expect(found.map(({ id }) => id)).toEqual([starts.id, ends.id]);
  expect(found[0]!.batches.map((b) => b.batchNo)).toEqual([today.batchNo, later.batchNo]);
  expect(await searchMedicines(db, pharm, '100%')).toHaveLength(1);
  expect(await searchMedicines(db, pharm, 'a_o')).toEqual([]);
  expect(await searchMedicines(db, pharm, 'a')).toEqual([]);
});

describe('looking up medicines for an assistant', () => {
  test('gives what is on the pack and never how much there is', async () => {
    const medicine = { name: 'Lookable 500', manufacturer: 'Acme', unit: 'capsule' };
    const { id } = await makeMedicine(db, medicine);
    const pack = {
      ...{ batchNo: 'LK-1', expiry: '2099-02-28', mfgDate: '2024-03-01' },
      ...{ packSize: 15, packMrpPaise: 32_50 },
    };
    await makeBatch(db, { ...pack, medicineId: id, createdBy: owner.id, qtyOnHand: 73 });
    // The whole answer: anything more, such as a count, would fail this.
    expect(await lookUpMedicines(db, pharm, ' lookable ')).toEqual([
      { id, ...medicine, isActive: true, batches: [pack] },
    ]);
  });

  test('finds also what is no longer sold, names that start with the text first', async () => {
    const ends = await makeMedicine(db, { name: 'Acme Findol' });
    const old = await makeMedicine(db, { name: 'Findol old', isActive: false });
    const starts = await makeMedicine(db, { name: 'FINDOL 250' });
    const found = await lookUpMedicines(db, pharm, 'findol');
    expect(found.map(({ id, isActive }) => [id, isActive])).toEqual([
      [starts.id, true],
      [old.id, false],
      [ends.id, true],
    ]);
  });

  test('gives the ten newest batches of each, also empty and expired ones', async () => {
    const [first, second] = [
      await makeMedicine(db, { name: 'Batchol 1' }),
      await makeMedicine(db, { name: 'Batchol 2' }),
    ];
    const newestFirst: string[] = [];
    for (let i = 0; i < 12; i++) {
      const values = { medicineId: first.id, createdBy: owner.id, qtyOnHand: 0 };
      const batch = await makeBatch(db, { ...values, expiry: inDays(-i) });
      newestFirst.unshift(batch.batchNo);
    }
    const other = await makeBatch(db, { medicineId: second.id, createdBy: owner.id });
    const found = await lookUpMedicines(db, pharm, 'batchol');
    expect(found.map(({ batches }) => batches.map(({ batchNo }) => batchNo))).toEqual([
      newestFirst.slice(0, 10),
      [other.batchNo],
    ]);
  });

  test('gives 20 at most, and nothing for a too short or long text', async () => {
    for (let i = 0; i < 21; i++) await makeMedicine(db, { name: `Plentol ${i}` });
    expect(await lookUpMedicines(db, pharm, 'plentol')).toHaveLength(20);
    expect(await lookUpMedicines(db, pharm, ' p ')).toEqual([]);
    expect(await lookUpMedicines(db, pharm, 'p'.repeat(61))).toEqual([]);
  });
});

test('a sale changed after its bill was made gets that bill, not "nothing is saved"', async () => {
  const [first, second] = [await makeMedicine(db), await makeMedicine(db)];
  for (const { id: medicineId } of [first, second]) {
    await makeBatch(db, { medicineId, createdBy: owner.id });
  }
  const requestId = randomUUID();
  const lines = [{ medicineId: first.id, qty: 10 }];
  const total = await shownTotal(lines);
  const saved = await sell({ requestId, lines, expectedTotalPaise: total });
  expect(saved).toHaveProperty('billId');

  const changed = [...lines, { medicineId: second.id, qty: 10 }];
  const again = {
    ...{ requestId, lines: changed },
    expectedTotalPaise: await shownTotal(changed),
  };
  expect(await sell(again)).toEqual(saved);
  expect(await stockOf(first.id)).toBe(90);
  expect(await stockOf(second.id)).toBe(100);
});

describe('correcting stock', () => {
  test('needs a reason and is in the audit log', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const { id: batchId } = await makeBatch(db, { medicineId, createdBy: owner.id });
    await expect(adjust({ batchId, qtyDelta: -4, reason: ' ' })).rejects.toMatchObject({
      field: 'reason',
    });
    expect(await stockOf(medicineId)).toBe(100);

    const taken = { batchId, qtyDelta: -4, reason: 'Broken strip' };
    expect(await adjust(taken)).toEqual({ qtyOnHand: 96 });
    const [movement] = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.batchId, batchId));
    expect(movement).toMatchObject({
      kind: 'adjust',
      qtyDelta: -4,
      reason: 'Broken strip',
    });
    const entries = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'stock.adjust'), eq(auditLog.entityId, batchId)));
    expect(entries).toMatchObject([
      {
        userId: pharm.id,
        entity: 'batch',
        detail: { movementId: movement!.id, medicineId, qtyDelta: -4 },
      },
    ]);
  });

  test('cannot go below zero, and can go to zero', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const batch = { medicineId, createdBy: owner.id, qtyOnHand: 5 };
    const { id: batchId } = await makeBatch(db, batch);
    const reason = 'Count';
    await expect(adjust({ batchId, qtyDelta: -6, reason })).rejects.toThrow(
      'This batch has only 5.'
    );
    await expect(adjust({ batchId, qtyDelta: 0, reason })).rejects.toThrow(
      ValidationError
    );
    expect(await stockOf(medicineId)).toBe(5);
    await adjust({ batchId, qtyDelta: -5, reason });
    expect(await stockOf(medicineId)).toBe(0);
  });

  test('sent twice is made once', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const { id: batchId } = await makeBatch(db, { medicineId, createdBy: owner.id });
    const form = { requestId: randomUUID(), batchId, qtyDelta: -4, reason: 'Broken' };
    const results = await Promise.all([adjust(form), adjust(form), adjust(form)]);
    expect(results).toEqual(Array(3).fill({ qtyOnHand: 96 }));
    expect(await stockOf(medicineId)).toBe(96);
    await expect(adjust({ ...form, qtyDelta: -5 })).rejects.toThrow(ConflictError);
    expect(await stockOf(medicineId)).toBe(96);
  });
});

test('low stock is at or below the reorder level, without expired stock', async () => {
  const createdBy = owner.id;
  const withStock = async (qtyOnHand: number, values = {}) => {
    const { id } = await makeMedicine(db, { reorderLevel: 20, ...values });
    await makeBatch(db, { medicineId: id, createdBy, qtyOnHand });
    return id;
  };
  const above = await withStock(21);
  const at = await withStock(20);
  const notSold = await withStock(1, { isActive: false });
  const expired = await withStock(0);
  await makeBatch(db, { medicineId: expired, createdBy, expiry: inDays(-1) });

  const low = new Map((await lowStock(db, pharm)).map((row) => [row.id, row.inStock]));
  expect([low.get(at), low.get(expired)]).toEqual([20, 0]);
  expect(low.has(above) || low.has(notSold)).toBe(false);

  const all = await listMedicines(db, pharm);
  expect(all.find(({ id }) => id === notSold)).toMatchObject({ inStock: 1 });
});

test('stock expiring within 90 days is listed, and so is expired stock', async () => {
  const { id: medicineId } = await makeMedicine(db);
  const batch = { medicineId, createdBy: owner.id };
  const expired = await makeBatch(db, { ...batch, expiry: inDays(-1) });
  const today = await makeBatch(db, { ...batch, expiry: inDays(0) });
  const edge = await makeBatch(db, { ...batch, expiry: inDays(90) });
  await makeBatch(db, { ...batch, expiry: inDays(91) });
  await makeBatch(db, { ...batch, expiry: inDays(5), qtyOnHand: 0 });
  const listed = (await expiringSoon(db, pharm)).filter(
    (row) => row.medicineId === medicineId
  );
  expect(listed.map((row) => [row.id, row.isExpired])).toEqual([
    [expired.id, true],
    [today.id, false],
    [edge.id, false],
  ]);
});

test('the H1 register lists H1 sales in the chosen days', async () => {
  const h1 = await makeMedicine(db, { scheduleH1: true });
  const plain = await makeMedicine(db);
  const doctor = await makeDoctor(db);
  for (const { id: medicineId } of [h1, plain]) {
    await makeBatch(db, { medicineId, createdBy: owner.id });
  }
  const lines = [h1, plain].map(({ id }) => ({ medicineId: id, qty: 6 }));
  const kept = await sold({ lines, prescriberName: 'Dr A. Outside' });
  const cancelled = await sold({ lines, doctorId: doctor.id });
  await cancelBill(db, owner, { billId: cancelled.bill.id, reason: 'Wrong medicine' });

  const today = { fromDate: istDate(), toDate: istDate() };
  const rows = (await h1Register(db, pharm, today)).filter(
    (row) => row.medicine === h1.name
  );
  expect(rows).toMatchObject([
    {
      billNo: kept.bill.billNo,
      patientName: kept.patient.name,
      prescriber: 'Dr A. Outside',
      batchNo: kept.items[0]!.batchNo,
      qty: 6,
      isCancelled: false,
    },
    { billNo: cancelled.bill.billNo, prescriber: doctor.name, isCancelled: true },
  ]);

  // What counts is the schedule on the day of the sale.
  await db.update(medicines).set({ scheduleH1: false }).where(eq(medicines.id, h1.id));
  await db.update(medicines).set({ scheduleH1: true }).where(eq(medicines.id, plain.id));
  const names = (await h1Register(db, pharm, today)).map((row) => row.medicine);
  expect(names).toContain(h1.name);
  expect(names).not.toContain(plain.name);

  const yesterday = { fromDate: inDays(-1), toDate: inDays(-1) };
  expect(await h1Register(db, pharm, yesterday)).toEqual([]);
});

describe('a medicine with its first stock', () => {
  type Input = Parameters<typeof addMedicineWithStock>[2];
  const firstBatch: Input['row'] = tenPacksOf15(0);
  const add = (input: Partial<Input> & { name: string }) => {
    const { name, ...rest } = input;
    return addMedicineWithStock(db, pharm, {
      requestId: randomUUID(),
      medicine: { ...NEW_MEDICINE, name },
      row: firstBatch,
      ...rest,
    });
  };

  test('is added in one go, and once for a form sent several times', async () => {
    const input = {
      ...{ requestId: randomUUID(), name: 'Firstol 10', supplier: ' Acme ' },
      row: { ...firstBatch, batchNo: ' b1 ', mfgDate: '2026-01-01' },
    };
    const results = await Promise.all([add(input), add(input), add(input)]);
    const { medicineId } = results[0]!;
    expect(results).toEqual(Array(3).fill({ medicineId }));
    expect(await db.$count(medicines, eq(medicines.name, 'Firstol 10'))).toBe(1);
    const { medicine, batches } = await getMedicine(db, pharm, medicineId);
    expect(medicine).toMatchObject({ name: 'Firstol 10', unit: 'tablet' });
    expect(batches).toHaveLength(1);
    expect(batches[0]).toMatchObject({
      ...{ batchNo: 'B1', mfgDate: '2026-01-01', expiry: '2099-02-28' },
      ...{ packSize: 15, packMrpPaise: 9_000, qtyOnHand: 150, supplier: 'Acme' },
    });
  });

  test.each([
    ['name', { name: ' ' }],
    ['mfgDate', { row: { ...firstBatch, mfgDate: '2098-01-01' } }],
    ['expiry', { row: { ...firstBatch, expiry: '2020-01-31' } }],
    ['packMrp', { row: { ...firstBatch, packMrpPaise: 0 } }],
  ])('with a wrong %s leaves nothing behind and names that box', async (field, wrong) => {
    const entries = await db.$count(auditLog);
    await expect(add({ name: 'Leftoverol 5', ...wrong })).rejects.toMatchObject({
      name: 'ValidationError',
      field,
    });
    expect(await db.$count(medicines, eq(medicines.name, 'Leftoverol 5'))).toBe(0);
    expect(await db.$count(auditLog)).toBe(entries);
  });

  test('is refused for a medicine that is on the list, whose stock stays', async () => {
    const { id, name } = await makeMedicine(db, { manufacturer: null });
    await expect(add({ name: name.toUpperCase() })).rejects.toMatchObject({
      field: 'name',
      message: 'This medicine is already on the list.',
    });
    expect(await stockOf(id)).toBe(0);
  });
});

describe('a delivery that was saved', () => {
  const billOf = (deliveryId: string) =>
    makePhoto(db, { kind: 'supplier_bill', deliveryId, createdBy: pharm.id });
  const billIds = async (medicineId: number) =>
    (await getMedicine(db, pharm, medicineId)).batches.map((b) => b.billDeliveryId);

  test('is read back as it was entered, and nothing of another one', async () => {
    const one = await makeMedicine(db);
    const two = await makeMedicine(db, { unit: 'bottle' });
    const id = randomUUID();
    await deliver({
      ...{ requestId: id, supplier: ' Example Distributors ' },
      rows: [
        tenPacksOf15(one.id),
        { ...tenPacksOf15(two.id), batchNo: 'c-2', packSize: 1, packs: 5 },
      ],
    });
    // Shortly after midnight in India, still the day before in London.
    await db
      .update(stockMovements)
      .set({ createdAt: new Date('2026-12-27T19:00:00Z') })
      .where(eq(stockMovements.requestId, id));
    await deliver({ supplier: 'Someone Else', rows: [tenPacksOf15(one.id)] });
    await adjust({
      batchId: (await getMedicine(db, pharm, one.id)).batches[0]!.id,
      ...{ qtyDelta: -4, reason: 'Broken' },
    });

    const batch = { expiry: '2099-02-28', packMrpPaise: 9_000 };
    expect(await getDelivery(db, pharm, id)).toEqual({
      ...{ id, supplier: 'Example Distributors', by: pharm.name },
      receivedOn: '2026-12-28',
      lines: [
        {
          ...{ medicineId: one.id, medicineName: one.name, unit: 'tablet' },
          ...{ ...batch, batchNo: 'AB-1', packSize: 15, units: 150 },
        },
        {
          ...{ medicineId: two.id, medicineName: two.name, unit: 'bottle' },
          ...{ ...batch, batchNo: 'C-2', packSize: 1, units: 5 },
        },
      ],
    });
  });

  test('has its own supplier, not that of a batch it only added to', async () => {
    const [known, fresh] = [await makeMedicine(db), await makeMedicine(db)];
    await deliver({ supplier: 'First Agency', rows: [tenPacksOf15(known.id)] });
    const id = randomUUID();
    await deliver({
      ...{ requestId: id, supplier: 'Second Agency' },
      rows: [tenPacksOf15(known.id), tenPacksOf15(fresh.id)],
    });
    expect((await getDelivery(db, pharm, id)).supplier).toBe('Second Agency');
  });

  test('that is not there, or is a correction, is not found', async () => {
    const id = randomUUID();
    const { id: medicineId } = await makeMedicine(db);
    const { batchId } = await receive(tenPacksOf15(medicineId));
    await adjust({ requestId: id, batchId, qtyDelta: 3, reason: 'Found' });
    for (const wrong of [id, randomUUID()]) {
      await expect(getDelivery(db, pharm, wrong)).rejects.toThrow(
        new NotFoundError('Delivery not found.')
      );
    }
  });

  test('is named by its batches while a photo of its bill is kept', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const rows = [tenPacksOf15(medicineId)];
    const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
    await deliver({ requestId: first, rows });
    await deliver({ rows: [{ ...rows[0]!, batchNo: 'ZZ-9', expiry: '2099-12-31' }] });
    expect(await billIds(medicineId)).toEqual([null, null]);
    await billOf(first);
    // Two pages of one bill are one delivery.
    await billOf(first);
    expect(await billIds(medicineId)).toEqual([first, null]);
    await deliver({ requestId: second, rows });
    await deliver({ requestId: third, rows });
    expect(await billIds(medicineId)).toEqual([first, null]);
    await billOf(second);
    expect(await billIds(medicineId)).toEqual([second, null]);
  });
});

describe('the manufacturing date of a batch in stock', () => {
  const setMfgDate = (batchId: number, mfgDate: string) =>
    setBatchMfgDate(db, pharm, { batchId, mfgDate });

  test('can be added and corrected, and each change is in the audit log once', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const old = { medicineId, createdBy: owner.id, mfgDate: null };
    const { id: batchId } = await makeBatch(db, old);
    await setMfgDate(batchId, '2025-02-01');
    await setMfgDate(batchId, '2025-02-01');
    await setMfgDate(batchId, '2025-03-01');
    const { batches } = await getMedicine(db, pharm, medicineId);
    expect(batches).toMatchObject([{ mfgDate: '2025-03-01', qtyOnHand: 100 }]);

    const entries = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'batch.update'), eq(auditLog.entityId, batchId)))
      .orderBy(asc(auditLog.id));
    const entry = { userId: pharm.id, entity: 'batch' };
    expect(entries).toMatchObject([
      {
        ...entry,
        detail: { from: { mfgDate: null }, to: { mfgDate: '2025-02-01' } },
      },
      {
        ...entry,
        detail: { from: { mfgDate: '2025-02-01' }, to: { mfgDate: '2025-03-01' } },
      },
    ]);
  });

  test('is never in the future or after the expiry', async () => {
    const { id: medicineId } = await makeMedicine(db);
    const batch = { medicineId, createdBy: owner.id, mfgDate: '2025-01-01' };
    const { id: expired } = await makeBatch(db, { ...batch, expiry: '2025-06-30' });
    const { id: good } = await makeBatch(db, batch);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T00:01:00+05:30') });
    await expect(setMfgDate(good, '2027-02-01')).rejects.toMatchObject({
      ...{ name: 'ValidationError', field: 'mfgDate' },
      message: 'The manufacturing date is in the future.',
    });
    await expect(setMfgDate(expired, '2025-07-01')).rejects.toMatchObject({
      ...{ name: 'ValidationError', field: 'mfgDate' },
      message: 'The manufacturing date is after the expiry.',
    });
    const { batches } = await getMedicine(db, pharm, medicineId);
    expect(batches.map(({ mfgDate }) => mfgDate)).toEqual(['2025-01-01', '2025-01-01']);
    await setMfgDate(good, '2027-01-01');
    await expect(setMfgDate(2_147_483_647, '2025-01-01')).rejects.toThrow(NotFoundError);
  });
});

describe('the medicine list', () => {
  test('has each medicine once, by name, with its batches in stock, the next to sell first', async () => {
    const createdBy = owner.id;
    const later = await makeMedicine(db, { name: 'Zzlist b' });
    const first = await makeMedicine(db, { name: 'ZZLIST A' });
    const batch = { medicineId: first.id, createdBy };
    await makeBatch(db, { ...batch, batchNo: 'NEW', expiry: '2098-01-31' });
    await makeBatch(db, { ...batch, batchNo: 'GONE', qtyOnHand: 0 });
    await makeBatch(db, { ...batch, batchNo: 'TODAY', expiry: istDate(), qtyOnHand: 5 });
    await makeBatch(db, { ...batch, batchNo: 'EXPIRED', expiry: inDays(-1) });

    const listed = (await listMedicines(db, pharm)).filter(({ name }) =>
      name.toLowerCase().startsWith('zzlist')
    );
    expect(listed.map(({ id }) => id)).toEqual([first.id, later.id]);
    expect(listed[0]!.batches.map(({ batchNo }) => batchNo)).toEqual([
      ...['EXPIRED', 'TODAY', 'NEW'],
    ]);
    expect(listed[0]!.batches[2]).toEqual({
      ...{ id: expect.any(Number), batchNo: 'NEW', mfgDate: '2024-01-01' },
      ...{ expiry: '2098-01-31', packSize: 10, packMrpPaise: 10_000, qtyOnHand: 100 },
    });
    // Without what has expired, which cannot be sold.
    expect(listed[0]!.inStock).toBe(105);
    expect(listed[1]).toMatchObject({ inStock: 0, batches: [] });
  });

  test('a medicine is added once and can be changed', async () => {
    const input = { ...NEW_MEDICINE, name: ' Ibuprofen 400 ', manufacturer: 'Acme' };
    const { medicineId } = await saveMedicine(db, pharm, input);
    await expect(
      saveMedicine(db, pharm, { ...input, name: 'ibuprofen 400' })
    ).rejects.toMatchObject({ field: 'name' });

    await saveMedicine(db, pharm, { ...input, medicineId, unit: 'capsule' });
    const { medicine } = await getMedicine(db, pharm, medicineId);
    expect(medicine).toMatchObject({ name: 'Ibuprofen 400', unit: 'capsule' });
  });

  test('every change is in the audit log, with the old and new H1 mark, GST and sale', async () => {
    const input = { ...NEW_MEDICINE, name: 'Loggedol 10', scheduleH1: true };
    const { medicineId } = await saveMedicine(db, pharm, input);
    const save = (change: Partial<MedicineInput>) =>
      saveMedicine(db, pharm, { ...input, medicineId, ...change });
    // Off for one sale, and on again.
    await save({ scheduleH1: false });
    await save({});
    await save({});
    await save({
      name: 'Loggedol 20',
      unit: 'capsule',
      gstRateBp: 1800,
      isActive: false,
    });
    const entries = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entity, 'medicine'), eq(auditLog.entityId, medicineId)))
      .orderBy(asc(auditLog.id));
    expect(entries.map(({ userId }) => userId)).toEqual(Array(4).fill(pharm.id));
    expect(entries.map(({ action, detail }) => [action, detail])).toEqual([
      ['medicine.create', { scheduleH1: true, gstRateBp: 500, isActive: true }],
      [
        'medicine.update',
        {
          ...{ fields: ['scheduleH1'], from: { scheduleH1: true } },
          to: { scheduleH1: false },
        },
      ],
      [
        'medicine.update',
        {
          ...{ fields: ['scheduleH1'], from: { scheduleH1: false } },
          to: { scheduleH1: true },
        },
      ],
      [
        'medicine.update',
        {
          fields: ['name', 'gstRateBp', 'unit', 'isActive'],
          from: { gstRateBp: 500, isActive: true },
          to: { gstRateBp: 1800, isActive: false },
        },
      ],
    ]);
  });

  test.each([
    ['name', { name: ' ' }],
    ['reorderLevel', { reorderLevel: -1 }],
    ['gstRateBp', { gstRateBp: -1 }],
    ['hsn', { hsn: '30' }],
  ])('a wrong %s is refused', async (field, wrong) => {
    await expect(
      saveMedicine(db, pharm, { ...NEW_MEDICINE, name: 'Wrong', ...wrong })
    ).rejects.toMatchObject({ name: 'ValidationError', field });
  });
});

test('other desks cannot sell or touch the stock', async () => {
  const front = await makeActor(db, 'front_desk');
  const days = { fromDate: istDate(), toDate: istDate() };
  const calls = [
    () => searchMedicines(db, front, 'para'),
    () => saleTaxRules(db, front),
    () => saveMedicine(db, front, { ...NEW_MEDICINE, name: 'X' }),
    () => getMedicine(db, front, 1),
    () => getDelivery(db, front, randomUUID()),
    () => listMedicines(db, front),
    () => lowStock(db, front),
    () => receiveStock(db, front, { requestId: randomUUID(), rows: [tenPacksOf15(1)] }),
    () =>
      addMedicineWithStock(db, front, {
        requestId: randomUUID(),
        medicine: { ...NEW_MEDICINE, name: 'X' },
        row: tenPacksOf15(1),
      }),
    () => setBatchMfgDate(db, front, { batchId: 1, mfgDate: '2025-01-01' }),
    () => searchDeliveryMedicines(db, front, 'para'),
    () => lookUpMedicines(db, front, 'para'),
    () => getDeliveryMedicine(db, front, 1),
    () => listSuppliers(db, front),
    () =>
      adjustStock(db, front, {
        ...{ requestId: randomUUID(), batchId: 1, qtyDelta: 1, reason: 'x' },
      }),
    () => expiringSoon(db, front),
    () => h1Register(db, front, days),
    () =>
      sellMedicines(db, front, {
        requestId: randomUUID(),
        patientId,
        lines: [{ medicineId: 1, qty: 1 }],
        discountPaise: 0,
        payments: [],
        expectedTotalPaise: 0,
      }),
  ];
  for (const call of calls) await expect(call()).rejects.toThrow(ForbiddenError);
});

// Several connections at once: shows a race only with TEST_DATABASE_URL.
test('deliveries and sales of the same medicines never wait for each other forever', async () => {
  const ids = [(await makeMedicine(db)).id, (await makeMedicine(db)).id];
  const rows = ids.map(tenPacksOf15);
  await deliver({ rows });
  const lines = ids.map((medicineId) => ({ medicineId, qty: 10 }));
  await Promise.all(
    Array.from({ length: 8 }, (_, i) => {
      const fresh = rows.map((row) => ({ ...row, batchNo: `NEW-${i % 2}` }));
      const delivery = [...rows, ...fresh];
      return [
        deliver({ rows: i % 2 ? delivery : delivery.toReversed() }),
        sell({ lines, expectedTotalPaise: 12_000 }),
      ];
    }).flat()
  );
  for (const id of ids) expect(await stockOf(id)).toBe(150 + 8 * 300 - 8 * 10);
});

test('stock added, sold and corrected at the same time adds up', async () => {
  const { id: medicineId } = await makeMedicine(db);
  const { batchId } = await receive(tenPacksOf15(medicineId));
  const work = Array.from({ length: 8 }, () => [
    receive({ ...tenPacksOf15(medicineId), packs: 1 }),
    sell({ lines: [{ medicineId, qty: 10 }], expectedTotalPaise: 6_000 }),
    adjust({ batchId, qtyDelta: -1, reason: 'Count' }),
  ]).flat();
  for (const result of await Promise.all(work))
    expect(result).not.toHaveProperty('changed');

  const expected = 150 + 8 * (15 - 10 - 1);
  expect(await stockOf(medicineId)).toBe(expected);
  const [moved] = await db
    .select({ total: sum(stockMovements.qtyDelta).mapWith(Number) })
    .from(stockMovements)
    .innerJoin(medicineBatches, eq(medicineBatches.id, stockMovements.batchId))
    .where(eq(medicineBatches.medicineId, medicineId));
  expect(moved!.total).toBe(expected);
});

test('one form sent several times at once is saved once', async () => {
  const { id: medicineId } = await makeMedicine(db);
  const batch = tenPacksOf15(medicineId);
  const requestId = randomUUID();
  const rows = [batch, { ...batch, batchNo: 'AB-2' }];
  const results = await Promise.all(
    Array.from({ length: 8 }, () => deliver({ requestId, rows }))
  );
  for (const result of results) expect(result).toEqual(results[0]);
  expect(await stockOf(medicineId)).toBe(300);
});

test('a new batch entered twice at once becomes one batch', async () => {
  const { id: medicineId } = await makeMedicine(db);
  const batch = tenPacksOf15(medicineId);
  await Promise.all([receive(batch), receive(batch)]);
  const { batches } = await getMedicine(db, pharm, medicineId);
  expect(batches.map(({ qtyOnHand }) => qtyOnHand)).toEqual([300]);
});
