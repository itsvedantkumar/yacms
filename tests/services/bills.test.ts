import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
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
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  appointments,
  billItems,
  bills,
  medicineBatches,
  numberSeries,
  shareLinks,
  stockMovements,
} from '@/db/schema';
import { financialYear, istDate } from '@/domain/dates';
import { ConflictError, ForbiddenError, NotFoundError } from '@/domain/errors';
import {
  createBill,
  type CreateBillInput,
  createShareLink,
  getBill,
  getSharedBill,
  hasShareLinks,
  listBills,
  recordPayment,
  turnOffShareLinks,
} from '@/services/bills';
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
  updateSettings,
} from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let lab: Actor;
let doctorId: number;
let patientId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  doctorId = (await makeDoctor(db)).id;
});
afterAll(() => testDb.close());
beforeEach(async () => {
  patientId = (await makePatient(db, { createdBy: front.id })).id;
});
afterEach(async () => {
  vi.useRealTimers();
  await updateSettings(db, {
    clinicGstin: null,
    pharmacyGstin: null,
    ipdMedicinesExempt: true,
  });
});

type Change = Partial<CreateBillInput>;

const opd = (change: Change = {}) =>
  createBill(db, front, {
    requestId: randomUUID(),
    type: 'opd',
    patientId,
    lines: [{ kind: 'consultation', doctorId, visitType: 'new' }],
    discountPaise: 0,
    payments: [],
    ...change,
  });

const sale = (medicineId: number, qty: number, change: Change = {}) =>
  createBill(db, pharm, {
    requestId: randomUUID(),
    type: 'pharmacy',
    patientId,
    lines: [{ kind: 'medicine', medicineId, qty }],
    discountPaise: 0,
    payments: [],
    ...change,
  });

const stockOf = async (batchId: number) =>
  (await db.select().from(medicineBatches).where(eq(medicineBatches.id, batchId)))[0]!
    .qtyOnHand;

const lastNumber = async (series: string) =>
  (
    await db
      .select()
      .from(numberSeries)
      .where(
        and(
          eq(numberSeries.series, series),
          eq(numberSeries.fy, financialYear(istDate()))
        )
      )
  )[0]?.lastNo ?? 0;

describe('bill numbers', () => {
  test('20 at once are consecutive, and failed bills leave no gap', async () => {
    const before = await lastNumber('OPD');
    const others = await Promise.all(
      Array.from({ length: 20 }, () => makePatient(db, { createdBy: front.id }))
    );
    const failing = () =>
      db.transaction(async (tx) => {
        await createBill(tx, front, {
          requestId: randomUUID(),
          type: 'opd',
          patientId,
          lines: [{ kind: 'consultation', doctorId, visitType: 'new' }],
          discountPaise: 0,
          payments: [],
        });
        throw new Error('fails after the number was taken');
      });
    const results = await Promise.allSettled(
      others.flatMap((p, i) =>
        i % 5 === 0 ? [failing(), opd({ patientId: p.id })] : [opd({ patientId: p.id })]
      )
    );
    const numbers = results
      .filter((r) => r.status === 'fulfilled')
      .map((r) => Number((r.value as { billNo: string }).billNo.split('/')[2]))
      .sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => before + 1 + i));
  });

  test('year and bill date follow the calendar in India', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-31T18:00:00Z') });
    const last = (await opd()).billNo;
    expect(last).toMatch(/^OPD\/26-27\/\d{6}$/);
    vi.setSystemTime(new Date('2027-03-31T19:00:00Z'));
    const bill = await opd();
    // The count goes on in the new year.
    const next = String(Number(last.slice(-6)) + 1).padStart(6, '0');
    expect(bill.billNo).toBe(`OPD/27-28/${next}`);
    const view = await getBill(db, front, bill.billId);
    expect(istDate(view.bill.createdAt)).toBe('2027-04-01');
    const listed = await listBills(db, front, {
      patientId,
      fromDate: '2027-04-01',
      toDate: '2027-04-01',
      limit: 10,
    });
    expect(listed.map((b) => b.billNo)).toEqual([bill.billNo]);
  });
});

describe('OPD bills', () => {
  test('reads fees and prices from the database, whatever the client sends', async () => {
    const service = await makeService(db, { name: 'Dressing', pricePaise: 15_000 });
    const tampered = {
      kind: 'service',
      serviceId: service.id,
      qty: 2,
      unitPricePaise: 1,
      amountPaise: 1,
    } as const;
    const { billId } = await opd({
      lines: [
        { kind: 'consultation', doctorId, visitType: 'follow_up' },
        tampered,
        { kind: 'custom', description: 'Certificate', amountPaise: 5_000 },
      ],
    });
    const { bill, items, doctor, seller, createdByName } = await getBill(
      db,
      front,
      billId
    );
    expect(items.map((i) => [i.kind, i.qty, i.amountPaise, i.shareBp])).toEqual([
      ['consultation', 1, 20_000, 7000],
      ['service', 2, 30_000, null],
      ['custom', 1, 5_000, null],
    ]);
    expect(bill).toMatchObject({
      totalPaise: 55_000,
      paidPaise: 0,
      balancePaise: 55_000,
      docTitle: 'Bill cum Receipt',
      taxed: false,
    });
    expect(doctor?.id).toBe(doctorId);
    expect(seller).toMatchObject({ name: 'Test Clinic', gstin: null });
    expect(createdByName).toBe(front.name);
  });

  test('links the visit once and shows its token number', async () => {
    const sitting = await makeSitting(db, { doctorId });
    const visit = await makeAppointment(db, {
      createdBy: front.id,
      patientId,
      doctorId,
      sittingId: sitting.id,
    });
    const { billId } = await opd({ appointmentId: visit.id });
    const [row] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.id, visit.id));
    expect(row!.billId).toBe(billId);
    expect((await getBill(db, front, billId)).tokenNo).toBe(visit.tokenNo);
    await expect(opd({ appointmentId: visit.id })).rejects.toThrow(
      'The fee for this visit is already collected.'
    );
  });

  describe('the follow-up terms', () => {
    async function billFor(
      visitType: 'new' | 'follow_up',
      terms: { followUpDays: number; followUpFeePaise?: number }
    ) {
      const { id } = await makeDoctor(db, terms);
      const visit = await makeAppointment(db, {
        createdBy: front.id,
        patientId,
        doctorId: id,
        sittingId: (await makeSitting(db, { doctorId: id })).id,
        date: '2026-12-28',
        visitType,
      });
      const { billId } = await opd({
        appointmentId: visit.id,
        lines: [{ kind: 'consultation', doctorId: id, visitType }],
      });
      return (await getBill(db, front, billId)).followUp;
    }

    test('of a new visit are the fee and the last day, counted from the visit', async () => {
      expect(await billFor('new', { followUpDays: 7 })).toEqual({
        feePaise: 20_000,
        lastDay: '2027-01-04',
      });
      expect(await billFor('new', { followUpDays: 1, followUpFeePaise: 0 })).toEqual({
        feePaise: 0,
        lastDay: '2026-12-29',
      });
    });

    test('are left out without a window and on other bills', async () => {
      expect(await billFor('new', { followUpDays: 0 })).toBeNull();
      expect(await billFor('follow_up', { followUpDays: 7 })).toBeNull();
      const services = await opd({
        lines: [{ kind: 'custom', description: 'Certificate', amountPaise: 5_000 }],
      });
      expect((await getBill(db, front, services.billId)).followUp).toBeNull();
    });
  });

  test("refuses another patient's visit and a cancelled visit", async () => {
    const sitting = await makeSitting(db, { doctorId });
    const other = await makePatient(db, { createdBy: front.id });
    const visit = { createdBy: front.id, doctorId, sittingId: sitting.id };
    const theirs = await makeAppointment(db, { ...visit, patientId: other.id });
    const cancelled = await makeAppointment(db, {
      ...visit,
      patientId,
      status: 'cancelled',
    });
    await expect(opd({ appointmentId: theirs.id })).rejects.toThrow(NotFoundError);
    await expect(opd({ appointmentId: cancelled.id })).rejects.toThrow(
      'This visit was cancelled.'
    );
  });

  test('a free follow-up still makes a bill', async () => {
    const free = await makeDoctor(db, { followUpFeePaise: 0 });
    const { billId } = await opd({
      lines: [{ kind: 'consultation', doctorId: free.id, visitType: 'follow_up' }],
    });
    expect((await getBill(db, front, billId)).bill.totalPaise).toBe(0);
  });

  test.each<[string, Change]>([
    ['no lines', { lines: [] }],
    [
      'a custom line of zero',
      { lines: [{ kind: 'custom', description: 'x', amountPaise: 0 }] },
    ],
    [
      'a blank custom line',
      { lines: [{ kind: 'custom', description: ' ', amountPaise: 100 }] },
    ],
    ['a line of another desk', { lines: [{ kind: 'lab_test', serviceId: 1 }] }],
    ['a discount without a reason', { discountPaise: 100, discountReason: ' ' }],
    ['a negative discount', { discountPaise: -100, discountReason: 'x' }],
    ['a discount above the total', { discountPaise: 50_001, discountReason: 'x' }],
    ['a payment of zero', { payments: [{ mode: 'cash', amountPaise: 0 }] }],
    [
      'payments above the total',
      {
        payments: [
          { mode: 'cash', amountPaise: 30_000 },
          { mode: 'upi', amountPaise: 20_001 },
        ],
      },
    ],
  ])('refuses %s and saves nothing', async (_, change) => {
    await expect(opd(change)).rejects.toMatchObject({ name: 'ValidationError' });
    expect(await db.$count(bills, eq(bills.patientId, patientId))).toBe(0);
  });

  test.each([0, 1.5, 10_000])('refuses a quantity of %s', async (qty) => {
    const service = await makeService(db);
    await expect(
      opd({ lines: [{ kind: 'service', serviceId: service.id, qty }] })
    ).rejects.toMatchObject({ field: 'lines' });
  });

  test('refuses a service of another price list, an old one, and a doctor fee without a doctor', async () => {
    const line = (serviceId: number) => ({
      lines: [{ kind: 'service' as const, serviceId, qty: 1 }],
    });
    const wrongList = await makeService(db, { dept: 'ipd' });
    const old = await makeService(db, { isActive: false });
    const fee = await makeService(db, { isDoctorFee: true });
    await expect(opd(line(wrongList.id))).rejects.toThrow('price list');
    await expect(opd(line(old.id))).rejects.toThrow('price list');
    await expect(opd(line(fee.id))).rejects.toThrow('Choose the doctor');
  });

  test('gives a doctor a share of a service only when it is a doctor fee', async () => {
    const { id: doctorId } = await makeDoctor(db);
    const plain = await makeService(db);
    const fee = await makeService(db, { isDoctorFee: true });
    const { billId } = await opd({
      lines: [plain, fee].map(({ id }) => ({
        ...{ kind: 'service' as const, serviceId: id, qty: 1, doctorId },
      })),
    });
    const { items } = await getBill(db, front, billId);
    expect(items.map((item) => item.doctorId)).toEqual([null, doctorId]);
    expect(items[0]!.shareBp).toBeNull();
    expect(items[1]!.shareBp).not.toBeNull();
  });

  test('saves the discount with its reason and takes several payments', async () => {
    const { billId } = await opd({
      discountPaise: 5_000,
      discountReason: 'Staff family',
      payments: [
        { mode: 'cash', amountPaise: 20_000 },
        { mode: 'upi', amountPaise: 25_000, reference: 'UTR1' },
      ],
    });
    const { bill, payments } = await getBill(db, front, billId);
    expect(bill).toMatchObject({
      subtotalPaise: 50_000,
      discountPaise: 5_000,
      discountReason: 'Staff family',
      totalPaise: 45_000,
      paidPaise: 45_000,
      balancePaise: 0,
    });
    expect(payments.map((p) => [p.mode, p.amountPaise, p.reference])).toEqual([
      ['cash', 20_000, null],
      ['upi', 25_000, 'UTR1'],
    ]);
    expect(payments[0]!.receiptNo).toMatch(/^RCP\//);
    expect(payments[0]!.receivedByName).toBe(front.name);
  });
});

describe('the same request twice', () => {
  test('makes one bill, one after the other or at the same moment', async () => {
    const requestId = randomUUID();
    const pay: Change = { requestId, payments: [{ mode: 'cash', amountPaise: 50_000 }] };
    const results = await Promise.all([opd(pay), opd(pay), opd(pay)]);
    expect(new Set(results.map((r) => r.billId)).size).toBe(1);
    expect(await opd(pay)).toEqual(results[0]);
    const { payments } = await getBill(db, front, results[0].billId);
    expect(payments).toHaveLength(1);
  });

  test('is refused for another patient or another kind of bill', async () => {
    const requestId = randomUUID();
    await opd({ requestId });
    const other = await makePatient(db, { createdBy: front.id });
    await expect(opd({ requestId, patientId: other.id })).rejects.toThrow(ConflictError);
    const test1 = await makeService(db, { dept: 'lab' });
    await expect(
      createBill(db, lab, {
        requestId,
        type: 'lab',
        patientId,
        lines: [{ kind: 'lab_test', serviceId: test1.id }],
        discountPaise: 0,
        payments: [],
      })
    ).rejects.toThrow(ConflictError);
  });
});

describe('pharmacy bills', () => {
  test('sells the earliest expiry first, across batches, and never an expired one', async () => {
    const medicine = await makeMedicine(db, { name: 'Paracetamol' });
    const batch = { createdBy: pharm.id, medicineId: medicine.id };
    const late = await makeBatch(db, { ...batch, expiry: '2099-06-30', qtyOnHand: 10 });
    const soon = await makeBatch(db, { ...batch, expiry: istDate(), qtyOnHand: 4 });
    const yesterday = istDate(new Date(Date.now() - 24 * 60 * 60 * 1000));
    const expired = await makeBatch(db, { ...batch, expiry: yesterday });

    const { billId, billNo } = await sale(medicine.id, 7);
    expect(billNo).toMatch(/^PH\//);
    const { items, bill, seller } = await getBill(db, pharm, billId);
    expect(items.map((i) => [i.lineNo, i.batchNo, i.qty, i.expiry])).toEqual([
      [1, soon.batchNo, 4, soon.expiry],
      [2, late.batchNo, 3, '2099-06-30'],
    ]);
    expect(items[0]).toMatchObject({
      description: 'Paracetamol',
      manufacturer: 'Test Pharma',
      hsnSac: '3004',
      unitPricePaise: 1_000,
    });
    expect(bill).toMatchObject({ totalPaise: 7_000, docTitle: 'Cash Memo' });
    expect(seller.name).toBe('Test Pharmacy');
    expect(await stockOf(soon.id)).toBe(0);
    expect(await stockOf(late.id)).toBe(7);
    expect(await stockOf(expired.id)).toBe(100);
    const moves = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.billId, billId))
      .orderBy(asc(stockMovements.id));
    expect(moves.map((m) => [m.kind, m.batchId, m.qtyDelta])).toEqual([
      ['sale', soon.id, -4],
      ['sale', late.id, -3],
    ]);

    await expect(sale(medicine.id, 8)).rejects.toThrow(
      'Only 7 tablet of Paracetamol in stock.'
    );
    expect(await stockOf(late.id)).toBe(7);
  });

  test('two lines of one medicine cannot take more than the stock', async () => {
    const medicine = await makeMedicine(db);
    await makeBatch(db, { createdBy: pharm.id, medicineId: medicine.id, qtyOnHand: 5 });
    const line = { kind: 'medicine', medicineId: medicine.id, qty: 3 } as const;
    await expect(sale(medicine.id, 3, { lines: [line, line] })).rejects.toThrow(
      'Only 5 tablet'
    );
  });

  test('20 people buying the last 5 units: exactly 5 get one', async () => {
    const medicine = await makeMedicine(db);
    const batch = await makeBatch(db, {
      createdBy: pharm.id,
      medicineId: medicine.id,
      qtyOnHand: 5,
    });
    const buyers = await Promise.all(
      Array.from({ length: 20 }, () => makePatient(db, { createdBy: front.id }))
    );
    const results = await Promise.allSettled(
      buyers.map((p) => sale(medicine.id, 1, { patientId: p.id }))
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    for (const r of results) {
      if (r.status === 'rejected') expect(r.reason.message).toMatch(/^Only 0 tablet/);
    }
    expect(await stockOf(batch.id)).toBe(0);
  });

  test('sales of the same medicines in opposite order do not block each other', async () => {
    const [a, b] = [await makeMedicine(db), await makeMedicine(db)];
    for (const m of [a, b]) {
      await makeBatch(db, { createdBy: pharm.id, medicineId: m.id });
    }
    const buyers = await Promise.all(
      Array.from({ length: 12 }, () => makePatient(db, { createdBy: front.id }))
    );
    await Promise.all(
      buyers.map((p, i) =>
        sale(a.id, 1, {
          patientId: p.id,
          lines: (i % 2 ? [a, b] : [b, a]).map((m) => ({
            kind: 'medicine',
            medicineId: m.id,
            qty: 1,
          })),
        })
      )
    );
  });

  test('a full pack costs exactly its MRP', async () => {
    const medicine = await makeMedicine(db);
    await makeBatch(db, {
      createdBy: pharm.id,
      medicineId: medicine.id,
      packSize: 15,
      packMrpPaise: 10_000,
    });
    const { billId } = await sale(medicine.id, 15);
    const { items, bill } = await getBill(db, pharm, billId);
    expect(items[0]!.grossPaise).toBe(10_000);
    expect(bill.totalPaise).toBe(10_000);
  });

  test('with a GST number, tax is taken out of the price per rate', async () => {
    await updateSettings(db, { pharmacyGstin: '29ABCDE1234F1Z5' });
    const make = async (gstRateBp: number, packMrpPaise: number) => {
      const medicine = await makeMedicine(db, { gstRateBp });
      await makeBatch(db, {
        createdBy: pharm.id,
        medicineId: medicine.id,
        packMrpPaise,
      });
      return { kind: 'medicine', medicineId: medicine.id, qty: 10 } as const;
    };
    const nil = await make(0, 5_000);
    const five = await make(500, 10_500);
    const eighteen = await make(1800, 11_800);
    const title = async (lines: CreateBillInput['lines']) =>
      (await getBill(db, pharm, (await sale(0, 0, { lines })).billId)).bill.docTitle;

    const { billId } = await sale(0, 0, { lines: [nil, five, eighteen] });
    const { bill, items } = await getBill(db, pharm, billId);
    expect(items.map((i) => [i.taxablePaise, i.taxPaise])).toEqual([
      [5_000, 0],
      [10_000, 500],
      [10_000, 1_800],
    ]);
    expect(bill).toMatchObject({
      docTitle: 'Invoice-cum-Bill of Supply',
      sellerGstin: '29ABCDE1234F1Z5',
      taxed: true,
      taxablePaise: 25_000,
      taxPaise: 2_300,
      totalPaise: 27_300,
    });
    expect(await title([five, eighteen])).toBe('Tax Invoice');
    expect(await title([nil])).toBe('Bill of Supply');
  });

  test('a Schedule H1 medicine needs a prescriber', async () => {
    const medicine = await makeMedicine(db, { scheduleH1: true });
    await makeBatch(db, { createdBy: pharm.id, medicineId: medicine.id });
    await expect(sale(medicine.id, 1, { prescriberName: ' ' })).rejects.toMatchObject({
      field: 'prescriberName',
    });
    await sale(medicine.id, 1, { doctorId });
    const { billId } = await sale(medicine.id, 1, { prescriberName: 'Dr Outside' });
    expect((await getBill(db, pharm, billId)).bill.prescriberName).toBe('Dr Outside');
  });
});

describe('bills on an IPD account', () => {
  test('need an open admission of this patient and take no payment', async () => {
    const medicine = await makeMedicine(db);
    await makeBatch(db, { createdBy: pharm.id, medicineId: medicine.id });
    const onAccount: Change = { onIpdAccount: true };
    await expect(sale(medicine.id, 1, onAccount)).rejects.toThrow('not admitted');

    const other = await makePatient(db, { createdBy: front.id });
    const theirs = await makeAdmission(db, {
      createdBy: front.id,
      patientId: other.id,
      doctorId,
    });
    await expect(
      sale(medicine.id, 1, { ...onAccount, admissionId: theirs.id })
    ).rejects.toThrow('not admitted');

    const admission = await makeAdmission(db, {
      createdBy: front.id,
      patientId,
      doctorId,
    });
    await expect(
      sale(medicine.id, 1, {
        ...onAccount,
        payments: [{ mode: 'upi', amountPaise: 100 }],
      })
    ).rejects.toMatchObject({ name: 'ValidationError' });
    await expect(opd(onAccount)).rejects.toMatchObject({ name: 'ValidationError' });

    await updateSettings(db, { pharmacyGstin: '29ABCDE1234F1Z5' });
    const { billId } = await sale(medicine.id, 1, onAccount);
    expect((await getBill(db, pharm, billId)).bill).toMatchObject({
      admissionId: admission.id,
      onIpdAccount: true,
      balancePaise: 0,
      taxed: false,
      taxPaise: 0,
      docTitle: 'Bill of Supply',
    });
    await updateSettings(db, { ipdMedicinesExempt: false });
    const taxed = await sale(medicine.id, 1, onAccount);
    expect((await getBill(db, pharm, taxed.billId)).bill.docTitle).toBe('Tax Invoice');

    await expect(
      recordPayment(db, pharm, {
        requestId: randomUUID(),
        billId,
        mode: 'upi',
        amountPaise: 100,
      })
    ).rejects.toThrow('IPD account');
  });
});

test('a lab bill totals its tests and waits for the sample', async () => {
  const lines = [];
  for (const pricePaise of [12_000, 30_000]) {
    const service = await makeService(db, { dept: 'lab', pricePaise });
    lines.push({ kind: 'lab_test', serviceId: service.id } as const);
  }
  const { billId, billNo } = await createBill(db, lab, {
    requestId: randomUUID(),
    type: 'lab',
    patientId,
    lines,
    discountPaise: 0,
    payments: [],
  });
  expect(billNo).toMatch(/^LAB\//);
  expect((await getBill(db, lab, billId)).bill).toMatchObject({
    totalPaise: 42_000,
    labStatus: 'sample_pending',
  });
});

describe('who may do what', () => {
  test('each desk makes and reads only its own bills', async () => {
    const { billId } = await opd();
    await expect(getBill(db, pharm, billId)).rejects.toThrow(ForbiddenError);
    await expect(getBill(db, lab, billId)).rejects.toThrow(ForbiddenError);
    await expect(createShareLink(db, pharm, billId)).rejects.toThrow(ForbiddenError);
    await expect(
      createBill(db, pharm, {
        requestId: randomUUID(),
        type: 'opd',
        patientId,
        lines: [{ kind: 'consultation', doctorId, visitType: 'new' }],
        discountPaise: 0,
        payments: [],
      })
    ).rejects.toThrow(ForbiddenError);
    await expect(getBill(db, owner, 0)).rejects.toThrow(NotFoundError);
  });

  test('a list holds only the types the reader may see, newest first', async () => {
    const medicine = await makeMedicine(db);
    await makeBatch(db, { createdBy: pharm.id, medicineId: medicine.id });
    const first = await opd();
    const second = await sale(medicine.id, 1);
    const list = async (actor: Actor, limit = 10) =>
      (await listBills(db, actor, { patientId, limit })).map((b) => b.id);
    expect(await list(front)).toEqual([second.billId, first.billId]);
    expect(await list(front, 1)).toEqual([second.billId]);
    expect(await list(pharm)).toEqual([second.billId]);
    expect(await list(lab)).toEqual([]);
    await expect(
      listBills(db, pharm, { patientId, type: 'opd', limit: 10 })
    ).rejects.toThrow(ForbiddenError);
  });
});

describe('share links', () => {
  test('open their own bill only, for 30 days, and keep no token', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { billId } = await opd();
    await opd();
    const { url } = await createShareLink(db, front, billId);
    const token = url.split('/r/')[1]!;
    expect(token).toMatch(/^[\w-]{43}$/);
    const shared = await getSharedBill(db, token);
    expect(shared).toMatchObject({ bill: { id: billId } });
    expect(await getSharedBill(db, 'made-up')).toBeNull();
    const [row] = await db.select().from(shareLinks).where(eq(shareLinks.billId, billId));
    expect(JSON.stringify(row)).not.toContain(token);

    vi.setSystemTime(Date.now() + 31 * 24 * 60 * 60 * 1000);
    expect(await getSharedBill(db, token)).toBe('expired');
  });

  const share = async (billId: number) =>
    (await createShareLink(db, front, billId)).url.split('/r/')[1]!;

  test('all links of one bill can be turned off, and a new one works again', async () => {
    const { billId } = await opd();
    const other = await opd();
    expect(await hasShareLinks(db, front, billId)).toBe(false);
    const sent = [await share(billId), await share(billId)];
    const kept = await share(other.billId);
    expect(await hasShareLinks(db, front, billId)).toBe(true);

    await turnOffShareLinks(db, front, billId);
    for (const token of sent) expect(await getSharedBill(db, token)).toBe('expired');
    expect(await getSharedBill(db, kept)).toMatchObject({ bill: { id: other.billId } });
    expect(await hasShareLinks(db, front, billId)).toBe(false);
    const again = await share(billId);
    expect(await getSharedBill(db, again)).toMatchObject({ bill: { id: billId } });
  });

  test('only a desk that may read the bill can turn its links off', async () => {
    const { billId } = await opd();
    const token = await share(billId);
    await expect(turnOffShareLinks(db, pharm, billId)).rejects.toThrow(ForbiddenError);
    await expect(hasShareLinks(db, pharm, billId)).rejects.toThrow(ForbiddenError);
    await expect(turnOffShareLinks(db, front, 999_999)).rejects.toThrow(NotFoundError);
    expect(await getSharedBill(db, token)).toMatchObject({ bill: { id: billId } });
  });

  test('a made-up address that cannot be a link costs no question to the database', async () => {
    for (const token of ['x', 'a'.repeat(42), 'a'.repeat(44), `${'a'.repeat(42)}!`]) {
      expect(await getSharedBill(undefined as never, token)).toBeNull();
    }
  });
});

test('items are saved in the order they were entered', async () => {
  const { billId } = await opd({
    lines: ['one', 'two', 'three'].map((description) => ({
      kind: 'custom',
      description,
      amountPaise: 3_333,
    })),
  });
  const rows = await db
    .select()
    .from(billItems)
    .where(eq(billItems.billId, billId))
    .orderBy(asc(billItems.lineNo));
  expect(rows.map((r) => [r.lineNo, r.description])).toEqual([
    [1, 'one'],
    [2, 'two'],
    [3, 'three'],
  ]);
  const { bill } = await getBill(db, front, billId);
  expect([bill.totalPaise, bill.roundOffPaise]).toEqual([10_000, 1]);
});
