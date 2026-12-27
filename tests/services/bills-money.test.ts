import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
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
  admissions,
  appointments,
  auditLog,
  bills,
  medicineBatches,
  payments,
  stockMovements,
} from '@/db/schema';
import { ConflictError, ForbiddenError } from '@/domain/errors';
import {
  cancelBill,
  correctPaymentMode,
  createBill,
  type CreateBillInput,
  depositBalance,
  getBill,
  getPayment,
  insertBill,
  recordPayment,
  refundPayment,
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
  makeSitting,
} from '../helpers/fixtures';

const CASH_MESSAGE =
  'Cash of ₹2,00,000 or more from one patient is not allowed by income-tax rules. Take the rest by UPI, card or bank transfer.';
const LAKH = 1_00_000_00;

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
afterEach(() => vi.useRealTimers());

type Payments = CreateBillInput['payments'];

/** An OPD bill of any amount. */
const opd = (amountPaise: number, paid: Payments = []) =>
  createBill(db, front, {
    requestId: randomUUID(),
    type: 'opd',
    patientId,
    lines: [{ kind: 'custom', description: 'Procedure', amountPaise }],
    discountPaise: 0,
    payments: paid,
  });

const pay = (
  billId: number,
  amountPaise: number,
  mode: 'cash' | 'upi' = 'cash',
  requestId: string = randomUUID()
) => recordPayment(db, front, { requestId, billId, mode, amountPaise });

const deposit = (
  admissionId: number,
  amountPaise: number,
  mode: 'cash' | 'upi' = 'cash',
  requestId: string = randomUUID()
) => recordPayment(db, front, { requestId, admissionId, mode, amountPaise });

const refund = (
  target: { billId: number } | { admissionId: number },
  amountPaise: number,
  mode: 'cash' | 'upi' = 'cash',
  requestId: string = randomUUID()
) =>
  refundPayment(db, owner, {
    requestId,
    ...target,
    mode,
    amountPaise,
    reason: 'Mistake',
  });

const admit = () => makeAdmission(db, { createdBy: front.id, patientId, doctorId });
const billRow = async (billId: number) =>
  (await db.select().from(bills).where(eq(bills.id, billId)))[0]!;

describe('recordPayment', () => {
  test('part payments bring the balance to zero, and never below', async () => {
    const { billId } = await opd(100_000);
    const first = await pay(billId, 40_000);
    expect(first.receiptNo).toMatch(/^RCP\/\d\d-\d\d\/\d{6}$/);
    expect((await getBill(db, front, billId)).bill.balancePaise).toBe(60_000);
    await expect(pay(billId, 60_001, 'upi')).rejects.toThrow(
      'Amount is more than the balance due (₹600).'
    );
    await pay(billId, 60_000, 'upi');
    const view = await getBill(db, front, billId);
    expect(view.bill).toMatchObject({ paidPaise: 100_000, balancePaise: 0 });
    expect(view.payments.map((p) => [p.mode, p.amountPaise])).toEqual([
      ['cash', 40_000],
      ['upi', 60_000],
    ]);
  });

  test('ten payments at once cannot overpay the bill', async () => {
    const { billId } = await opd(30_000);
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => pay(billId, 10_000))
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect((await billRow(billId)).paidPaise).toBe(30_000);
  });

  test('the same request twice pays once, even when that paid the bill in full', async () => {
    const { billId } = await opd(10_000);
    const requestId = randomUUID();
    const again = () => pay(billId, 10_000, 'cash', requestId);
    const results = await Promise.all([again(), again(), again()]);
    expect(new Set(results.map((r) => r.paymentId)).size).toBe(1);
    expect(await again()).toEqual(results[0]);
    expect((await billRow(billId)).paidPaise).toBe(10_000);
  });

  test('a used request is refused for another bill, patient or a refund', async () => {
    const { billId } = await opd(10_000);
    const requestId = randomUUID();
    await pay(billId, 5_000, 'cash', requestId);
    const second = await opd(10_000);
    await expect(pay(second.billId, 5_000, 'cash', requestId)).rejects.toThrow(
      ConflictError
    );
    await expect(refund({ billId }, 5_000, 'cash', requestId)).rejects.toThrow(
      ConflictError
    );
    patientId = (await makePatient(db, { createdBy: front.id })).id;
    const other = await opd(10_000);
    await expect(pay(other.billId, 5_000, 'cash', requestId)).rejects.toThrow(
      ConflictError
    );
    expect((await billRow(other.billId)).paidPaise).toBe(0);
  });

  test('refuses a cancelled bill, a zero amount and the wrong desk', async () => {
    const { billId } = await opd(10_000);
    await expect(pay(billId, 0)).rejects.toMatchObject({ field: 'amount' });
    const input = {
      requestId: randomUUID(),
      billId,
      mode: 'upi',
      amountPaise: 1,
    } as const;
    await expect(recordPayment(db, pharm, input)).rejects.toThrow(ForbiddenError);
    await cancelBill(db, owner, { billId, reason: 'Wrong patient' });
    await expect(pay(billId, 5_000)).rejects.toThrow('This bill is cancelled.');
  });

  test('takes deposits only from the front desk and only until discharge', async () => {
    const admission = await admit();
    await deposit(admission.id, 5_000);
    const input = {
      requestId: randomUUID(),
      admissionId: admission.id,
      mode: 'upi',
      amountPaise: 1,
    } as const;
    await expect(recordPayment(db, lab, input)).rejects.toThrow(ForbiddenError);
    await db
      .update(admissions)
      .set({ status: 'discharged' })
      .where(eq(admissions.id, admission.id));
    await expect(deposit(admission.id, 5_000)).rejects.toThrow('already discharged');
  });
});

describe('cash limit', () => {
  test('refuses the cash that reaches two lakh in a day, over several bills', async () => {
    const first = await opd(3 * LAKH, [{ mode: 'cash', amountPaise: LAKH }]);
    const second = await opd(3 * LAKH);
    await expect(pay(second.billId, LAKH)).rejects.toThrow(CASH_MESSAGE);
    await expect(opd(LAKH, [{ mode: 'cash', amountPaise: LAKH }])).rejects.toThrow(
      CASH_MESSAGE
    );
    await pay(second.billId, LAKH - 1);
    await expect(pay(first.billId, 1)).rejects.toThrow(CASH_MESSAGE);
    await pay(first.billId, 2 * LAKH, 'upi');
  });

  test('counts one bill over several days, and one day from midnight in India', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T18:00:00Z') });
    const { billId } = await opd(4 * LAKH);
    await pay(billId, 1.5 * LAKH);
    // 00:30 the next day in India.
    vi.setSystemTime(new Date('2026-12-01T19:00:00Z'));
    await expect(pay(billId, 0.5 * LAKH)).rejects.toThrow(CASH_MESSAGE);
    await opd(1.5 * LAKH, [{ mode: 'cash', amountPaise: 1.5 * LAKH }]);
  });

  test('counts an admission as a whole', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T10:00:00Z') });
    const admission = await admit();
    await deposit(admission.id, 1.5 * LAKH);
    vi.setSystemTime(new Date('2026-12-05T10:00:00Z'));
    await expect(deposit(admission.id, 0.5 * LAKH)).rejects.toThrow(CASH_MESSAGE);
    const final = (cashPaise: number) =>
      db.transaction((tx) =>
        insertBill(tx, front, {
          requestId: randomUUID(),
          type: 'ipd',
          patientId,
          admissionId: admission.id,
          lines: [
            {
              kind: 'custom',
              description: 'Surgery',
              qty: 1,
              unitPricePaise: 4 * LAKH,
              grossPaise: 4 * LAKH,
              gstRateBp: 0,
            },
          ],
          discountPaise: 0,
          payments: [{ mode: 'cash', amountPaise: cashPaise }],
        })
      );
    await expect(final(0.5 * LAKH)).rejects.toThrow(CASH_MESSAGE);
    const { billId } = await final(0.4 * LAKH);
    await expect(pay(billId, 0.1 * LAKH)).rejects.toThrow(CASH_MESSAGE);
  });

  test('cash given back makes room again, but only for the cash it undoes', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T10:00:00Z') });
    const old = await opd(1.5 * LAKH, [{ mode: 'cash', amountPaise: 1.5 * LAKH }]);
    await cancelBill(db, owner, {
      billId: old.billId,
      reason: 'Wrong item',
      refundMode: 'cash',
    });
    const right = await opd(1.5 * LAKH, [{ mode: 'cash', amountPaise: 1.5 * LAKH }]);

    // The next day a refund of yesterday's cash gives no extra room.
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
    await refund({ billId: right.billId }, 1.5 * LAKH);
    await opd(1.9 * LAKH, [{ mode: 'cash', amountPaise: 1.9 * LAKH }]);
    await expect(opd(LAKH, [{ mode: 'cash', amountPaise: 0.1 * LAKH }])).rejects.toThrow(
      CASH_MESSAGE
    );
  });

  test('holds when payments on several bills arrive together', async () => {
    const made = [];
    for (let i = 0; i < 6; i++) made.push(await opd(LAKH));
    const results = await Promise.allSettled(made.map((b) => pay(b.billId, 0.6 * LAKH)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
  });
});

describe('refundPayment', () => {
  test('gives back at most what was paid, for the owner only, and is logged', async () => {
    const { billId } = await opd(50_000, [{ mode: 'upi', amountPaise: 30_000 }]);
    await expect(refund({ billId }, 30_001)).rejects.toThrow(
      'Refund is more than the amount paid (₹300).'
    );
    const input = {
      requestId: randomUUID(),
      billId,
      mode: 'cash',
      amountPaise: 10_000,
      reason: 'Mistake',
    } as const;
    await expect(refundPayment(db, front, input)).rejects.toThrow(ForbiddenError);
    await expect(
      refundPayment(db, owner, { ...input, reason: ' ' })
    ).rejects.toMatchObject({ field: 'reason' });

    const [first, second] = await Promise.all([
      refundPayment(db, owner, input),
      refundPayment(db, owner, input),
    ]);
    expect(second).toEqual(first);
    expect((await billRow(billId)).paidPaise).toBe(20_000);
    const logged = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entity, 'payment'), eq(auditLog.entityId, first.paymentId)));
    expect(logged.map((l) => [l.action, l.userId, l.detail])).toEqual([
      ['payment.refund', owner.id, { billId, mode: 'cash', amountPaise: 10_000 }],
    ]);
  });

  test('refunds of a deposit stop at the deposit balance, also all at once', async () => {
    const admission = await admit();
    await deposit(admission.id, 50_000, 'upi');
    const target = { admissionId: admission.id };
    await refund(target, 20_000);
    expect(await depositBalance(db, admission.id)).toBe(30_000);
    await expect(refund(target, 30_001)).rejects.toThrow('(₹300)');
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => refund(target, 10_000))
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(await depositBalance(db, admission.id)).toBe(0);
  });
});

describe('correctPaymentMode', () => {
  const correct = (paymentId: number, mode: 'cash' | 'upi', actor = owner) =>
    correctPaymentMode(db, actor, { paymentId, mode, reason: 'Pressed the wrong one' });
  const paymentRow = async (paymentId: number) =>
    (await db.select().from(payments).where(eq(payments.id, paymentId)))[0]!;

  test('changes the mode and nothing else, and is logged', async () => {
    const { billId } = await opd(50_000);
    const { paymentId } = await pay(billId, 30_000);
    const before = await paymentRow(paymentId);
    expect((await getBill(db, front, billId)).payments[0]!.correctedFrom).toBeNull();

    await correct(paymentId, 'upi');
    expect(await paymentRow(paymentId)).toEqual({ ...before, mode: 'upi' });
    const view = await getBill(db, front, billId);
    expect(view.bill.paidPaise).toBe(30_000);
    expect(view.payments).toMatchObject([{ mode: 'upi', correctedFrom: 'cash' }]);
    const logged = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'payment.correct_mode'));
    expect(logged).toMatchObject([
      {
        userId: owner.id,
        entity: 'payment',
        entityId: paymentId,
        detail: {
          fromMode: 'cash',
          mode: 'upi',
          amountPaise: 30_000,
          reason: 'Pressed the wrong one',
        },
      },
    ]);
  });

  test('works for a deposit', async () => {
    const admission = await admit();
    const { paymentId } = await deposit(admission.id, 5_000, 'upi');
    await correct(paymentId, 'cash');
    expect((await paymentRow(paymentId)).mode).toBe('cash');
    expect(await depositBalance(db, admission.id)).toBe(5_000);
  });

  test('is for the owner, needs a reason and another mode, and not for refunds', async () => {
    const { billId } = await opd(50_000);
    const { paymentId } = await pay(billId, 30_000);
    for (const actor of [front, pharm, lab]) {
      await expect(correct(paymentId, 'upi', actor)).rejects.toThrow(ForbiddenError);
    }
    await expect(
      correctPaymentMode(db, owner, { paymentId, mode: 'upi', reason: ' ' })
    ).rejects.toMatchObject({ field: 'reason' });
    await expect(correct(paymentId, 'cash')).rejects.toMatchObject({ field: 'mode' });
    const given = await refund({ billId }, 10_000);
    await expect(correct(given.paymentId, 'upi')).rejects.toThrow('refund');
    expect((await paymentRow(paymentId)).mode).toBe('cash');
    expect((await paymentRow(given.paymentId)).mode).toBe('cash');
  });

  test('ends at midnight in India', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T18:00:00Z') });
    const { billId } = await opd(50_000);
    const { paymentId } = await pay(billId, 30_000);
    vi.setSystemTime(new Date('2026-12-01T18:29:59Z'));
    await correct(paymentId, 'upi');
    vi.setSystemTime(new Date('2026-12-01T18:30:00Z'));
    await expect(correct(paymentId, 'cash')).rejects.toThrow('only on the day');
    expect((await paymentRow(paymentId)).mode).toBe('upi');
  });

  test('to cash obeys the cash limit, also when two arrive together', async () => {
    const paid = [];
    for (let i = 0; i < 2; i++) {
      const { billId } = await opd(LAKH);
      paid.push((await pay(billId, LAKH, 'upi')).paymentId);
    }
    const results = await Promise.allSettled(paid.map((id) => correct(id, 'cash')));
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const refused = results.findIndex((r) => r.status === 'rejected');
    await expect(correct(paid[refused]!, 'cash')).rejects.toThrow(CASH_MESSAGE);
    expect((await paymentRow(paid[refused]!)).mode).toBe('upi');
  });
});

test('getPayment gives the receipt its bill or admission number', async () => {
  const { billId, billNo } = await opd(10_000);
  const paid = await pay(billId, 10_000);
  const view = await getPayment(db, front, paid.paymentId);
  expect(view).toMatchObject({
    payment: { receiptNo: paid.receiptNo, receivedByName: front.name },
    patient: { id: patientId },
    seller: { name: 'Test Clinic' },
    billType: 'opd',
    billNo,
    ipNo: null,
  });
  await expect(getPayment(db, lab, paid.paymentId)).rejects.toThrow(ForbiddenError);

  const admission = await admit();
  const taken = await deposit(admission.id, 5_000);
  expect(await getPayment(db, front, taken.paymentId)).toMatchObject({
    billType: null,
    billNo: null,
    ipNo: admission.ipNo,
  });
  await expect(getPayment(db, lab, taken.paymentId)).rejects.toThrow(ForbiddenError);
});

describe('cancelBill', () => {
  test('refunds a paid pharmacy bill, returns its stock and keeps its number', async () => {
    const medicine = await makeMedicine(db);
    const batches = [];
    for (const expiry of ['2099-01-31', '2099-02-28']) {
      batches.push(
        await makeBatch(db, {
          createdBy: pharm.id,
          medicineId: medicine.id,
          expiry,
          qtyOnHand: 5,
        })
      );
    }
    const { billId, billNo } = await createBill(db, pharm, {
      requestId: randomUUID(),
      type: 'pharmacy',
      patientId,
      lines: [{ kind: 'medicine', medicineId: medicine.id, qty: 8 }],
      discountPaise: 0,
      payments: [{ mode: 'cash', amountPaise: 8_000 }],
    });
    const input = { billId, reason: 'Returned', refundMode: 'cash' } as const;
    await expect(cancelBill(db, pharm, input)).rejects.toThrow(ForbiddenError);
    await expect(cancelBill(db, front, input)).rejects.toThrow(ForbiddenError);
    await expect(cancelBill(db, owner, { ...input, reason: '' })).rejects.toMatchObject({
      field: 'reason',
    });
    await expect(
      cancelBill(db, owner, { billId, reason: 'Returned' })
    ).rejects.toMatchObject({ field: 'refundMode' });

    // Two clicks: one cancels, the other is told so.
    const results = await Promise.allSettled([
      cancelBill(db, owner, input),
      cancelBill(db, owner, input),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const view = await getBill(db, pharm, billId);
    expect(view.bill).toMatchObject({
      billNo,
      status: 'cancelled',
      cancelledBy: owner.id,
      cancelReason: 'Returned',
      paidPaise: 0,
      balancePaise: 0,
    });
    expect(view.payments.map((p) => [p.kind, p.amountPaise, p.reason])).toEqual([
      ['payment', 8_000, null],
      ['refund', 8_000, 'Returned'],
    ]);
    const stock = await db
      .select()
      .from(medicineBatches)
      .where(eq(medicineBatches.medicineId, medicine.id));
    expect(stock.map((b) => b.qtyOnHand)).toEqual([5, 5]);
    const moves = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.billId, billId));
    expect(moves.reduce((sum, m) => sum + m.qtyDelta, 0)).toBe(0);
    expect(moves.filter((m) => m.kind === 'sale_cancel')).toHaveLength(2);
    const logged = await db.select().from(auditLog).where(eq(auditLog.entityId, billId));
    expect(logged.map((l) => l.action)).toContain('bill.cancel');
  });

  test('frees the visit so that its fee can be collected again', async () => {
    const sitting = await makeSitting(db, { doctorId });
    const visit = await makeAppointment(db, {
      createdBy: front.id,
      patientId,
      doctorId,
      sittingId: sitting.id,
    });
    const collect = () =>
      createBill(db, front, {
        requestId: randomUUID(),
        type: 'opd',
        patientId,
        appointmentId: visit.id,
        lines: [{ kind: 'consultation', doctorId, visitType: 'new' }],
        discountPaise: 0,
        payments: [],
      });
    const { billId } = await collect();
    await cancelBill(db, owner, { billId, reason: 'Wrong fee' });
    const again = await collect();
    const [row] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.id, visit.id));
    expect(row!.billId).toBe(again.billId);
  });
});

describe('IPD final bill', () => {
  /** A deposit, a refund of part of it, one on-account sale and the final bill. */
  async function discharged() {
    const admission = await admit();
    await deposit(admission.id, 50_000, 'upi');
    await refund({ admissionId: admission.id }, 10_000, 'upi');
    const medicine = await makeMedicine(db);
    await makeBatch(db, { createdBy: pharm.id, medicineId: medicine.id });
    const sale = await createBill(db, pharm, {
      requestId: randomUUID(),
      type: 'pharmacy',
      patientId,
      onIpdAccount: true,
      lines: [{ kind: 'medicine', medicineId: medicine.id, qty: 10 }],
      discountPaise: 0,
      payments: [],
    });
    const linked = { qty: 1, unitPricePaise: 10_000, grossPaise: 10_000, gstRateBp: 0 };
    const final = await db.transaction(async (tx) => {
      const bill = await insertBill(tx, front, {
        requestId: randomUUID(),
        type: 'ipd',
        patientId,
        doctorId,
        admissionId: admission.id,
        lines: [
          {
            kind: 'custom',
            description: 'Room',
            qty: 1,
            unitPricePaise: 60_000,
            grossPaise: 60_000,
            gstRateBp: 0,
          },
          {
            kind: 'linked_bill',
            description: `Pharmacy bill ${sale.billNo}`,
            linkedBillId: sale.billId,
            ...linked,
          },
        ],
        discountPaise: 6_000,
        discountReason: 'Goodwill',
        payments: [{ mode: 'cash', amountPaise: 4_000 }],
      });
      await tx
        .update(admissions)
        .set({
          status: 'discharged',
          dischargedAt: new Date(),
          finalBillId: bill.billId,
        })
        .where(eq(admissions.id, admission.id));
      return bill;
    });
    return { admission, sale, final };
  }

  test('takes in the deposits and the on-account bills', async () => {
    const { admission, sale, final } = await discharged();
    expect(final.billNo).toMatch(/^IPD\//);
    const view = await getBill(db, front, final.billId);
    expect(view.bill).toMatchObject({
      totalPaise: 64_000,
      paidPaise: 44_000,
      balancePaise: 20_000,
    });
    expect(view.items.map((i) => i.discountPaise)).toEqual([6_000, 0]);
    expect(view.payments).toHaveLength(3);
    expect(view.ipNo).toBe(admission.ipNo);
    expect(await depositBalance(db, admission.id)).toBe(0);
    expect((await billRow(sale.billId)).settledInBillId).toBe(final.billId);
    await expect(
      cancelBill(db, owner, { billId: sale.billId, reason: 'x' })
    ).rejects.toThrow('Cancel the IPD final bill first.');
  });

  test('when cancelled reopens the stay with all its money as deposits', async () => {
    const { admission, sale, final } = await discharged();
    const requestId = randomUUID();
    const late = await pay(final.billId, 5_000, 'upi', requestId);
    await refund({ billId: final.billId }, 2_000, 'upi');

    await cancelBill(db, owner, { billId: final.billId, reason: 'Missed a charge' });
    expect(await billRow(final.billId)).toMatchObject({
      status: 'cancelled',
      paidPaise: 0,
    });
    const [reopened] = await db
      .select()
      .from(admissions)
      .where(eq(admissions.id, admission.id));
    expect(reopened).toMatchObject({
      status: 'admitted',
      dischargedAt: null,
      finalBillId: null,
    });
    // 500 - 100 deposit, 40 at discharge, 50 later, 20 given back.
    expect(await depositBalance(db, admission.id)).toBe(47_000);
    const rows = await db
      .select()
      .from(payments)
      .where(eq(payments.admissionId, admission.id));
    expect(rows).toHaveLength(5);
    expect(rows.every((p) => p.billId === null)).toBe(true);
    expect(await billRow(sale.billId)).toMatchObject({
      status: 'issued',
      onIpdAccount: true,
      settledInBillId: null,
    });

    // A late repeat of a payment made on the final bill still finds that payment.
    expect(await pay(final.billId, 5_000, 'upi', requestId)).toEqual(late);
    // Freed, so it can now be cancelled on its own.
    await cancelBill(db, owner, { billId: sale.billId, reason: 'Not used' });
    await refund({ admissionId: admission.id }, 47_000);
  });

  test('is not cancelled while the patient is admitted again', async () => {
    const { final } = await discharged();
    await admit();
    await expect(
      cancelBill(db, owner, { billId: final.billId, reason: 'x' })
    ).rejects.toThrow('admitted again');
    expect((await billRow(final.billId)).status).toBe('issued');
  });

  test('with more deposits than charges shows the money to give back', async () => {
    const admission = await admit();
    await deposit(admission.id, 50_000, 'upi');
    const prepared = {
      type: 'ipd',
      patientId,
      admissionId: admission.id,
      lines: [
        {
          kind: 'custom',
          description: 'Room',
          qty: 1,
          unitPricePaise: 30_000,
          grossPaise: 30_000,
          gstRateBp: 0,
        },
      ],
      discountPaise: 0,
    } as const;
    const make = (paid: Payments) =>
      db.transaction((tx) =>
        insertBill(tx, front, {
          ...prepared,
          lines: [...prepared.lines],
          requestId: randomUUID(),
          payments: paid,
        })
      );
    await expect(make([{ mode: 'upi', amountPaise: 1 }])).rejects.toThrow(
      'Amount is more than the balance due (₹0).'
    );
    const { billId } = await make([]);
    expect((await getBill(db, front, billId)).bill.balancePaise).toBe(-20_000);
    await refund({ billId }, 20_000);
    expect((await getBill(db, front, billId)).bill.balancePaise).toBe(0);
  });
});
