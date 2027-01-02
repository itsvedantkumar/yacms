import { randomUUID } from 'node:crypto';
import { asc, eq, gt, max } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { type Actor, OWNER_ONLY_MESSAGE, type Role } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissionCharges, appointments, auditLog, bills, payments } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ForbiddenError } from '@/domain/errors';
import {
  addCharge,
  admitPatient,
  dischargeAndBill,
  lastDayCharges,
  repeatCharges,
} from '@/services/admissions';
import { bookVisit, collectFee } from '@/services/appointments';
import {
  addBillLines,
  cancelBill,
  correctPaymentMode,
  createBill,
  createShareLink,
  getBill,
  getPayment,
  recordPayment,
  refundPayment,
} from '@/services/bills';
import { sellMedicines } from '@/services/stock';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makeService,
  makeSitting,
} from '../helpers/fixtures';

/** Only the owner makes bills and takes payments: every way to money, as every desk. */

const DESKS = ['front_desk', 'pharmacy', 'lab'] as const;
type Desk = (typeof DESKS)[number];

let testDb: TestDb;
let db: Db;
let owner: Actor;
/** The desks where the staff make bills, and the same people behind the lock. */
let open: Record<Desk, Actor>;
let locked: Record<Desk, Actor>;
let doctorId: number;
let sittingId: number;
let dressing: number;
let room: number;
let bloodCount: number;
let medicineId: number;
let patientId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  const staff = async (role: Role) => ({
    ...(await makeActor(db, role)),
    staffBilling: true,
  });
  owner = { ...(await staff('owner')), staffBilling: false };
  open = {
    front_desk: await staff('front_desk'),
    pharmacy: await staff('pharmacy'),
    lab: await staff('lab'),
  };
  const lock = (actor: Actor): Actor => ({ ...actor, staffBilling: false });
  locked = {
    front_desk: lock(open.front_desk),
    pharmacy: lock(open.pharmacy),
    lab: lock(open.lab),
  };
  doctorId = (await makeDoctor(db)).id;
  sittingId = (await makeSitting(db, { doctorId, maxPatients: 500 })).id;
  dressing = (await makeService(db, { pricePaise: 50_000 })).id;
  room = (await makeService(db, { dept: 'ipd', pricePaise: 150_000 })).id;
  bloodCount = (await makeService(db, { dept: 'lab', pricePaise: 30_000 })).id;
  medicineId = (await makeMedicine(db)).id;
  await makeBatch(db, { medicineId, createdBy: owner.id, qtyOnHand: 10_000 });
});
afterAll(() => testDb.close());
beforeEach(async () => {
  patientId = (await makePatient(db, { createdBy: owner.id })).id;
});

const cash = (amountPaise: number) => [{ mode: 'cash' as const, amountPaise }];
const form = () => ({ requestId: randomUUID(), discountPaise: 0, payments: cash(1_000) });
const visit = () => ({
  ...{ patientId, sittingId, date: istDate(), openedAt: new Date() },
  visitType: 'new' as const,
});

const LINES = {
  opd: () => [{ kind: 'service' as const, serviceId: dressing, qty: 1 }],
  pharmacy: () => [{ kind: 'medicine' as const, medicineId, qty: 10 }],
  lab: () => [{ kind: 'lab_test' as const, serviceId: bloodCount }],
};
type Type = keyof typeof LINES;
const makeBill = (actor: Actor, type: Type, more: { onIpdAccount?: boolean } = {}) =>
  createBill(db, actor, {
    ...{ ...form(), type, patientId, lines: LINES[type](), ...more },
    payments: more.onIpdAccount ? [] : cash(1_000),
  });
const payOn = (actor: Actor, billId: number) =>
  recordPayment(db, actor, {
    ...{ requestId: randomUUID(), billId, mode: 'upi', amountPaise: 2_000 },
  });
/** Of someone new each time: nobody is booked twice in one sitting. */
async function bookOnly() {
  const { id } = await makePatient(db, { createdBy: owner.id });
  const booking = { ...visit(), patientId: id, fee: null };
  return (await bookVisit(db, open.front_desk, booking)).appointmentId;
}

/** Each way to make a bill or take money outside the IPD. */
const WAYS: [name: string, desks: Desk[], run: (actor: Actor) => Promise<unknown>][] = [
  ['a bill without a visit', ['front_desk'], (actor) => makeBill(actor, 'opd')],
  [
    'a visit booked with its fee',
    ['front_desk'],
    (actor) => bookVisit(db, actor, { ...visit(), fee: { ...form(), lines: [] } }),
  ],
  [
    'the fee of a booked visit',
    ['front_desk'],
    async (actor) =>
      collectFee(db, actor, { appointmentId: await bookOnly(), ...form(), lines: [] }),
  ],
  [
    'items on the bill of a visit',
    ['front_desk'],
    async (actor) => {
      const { id } = await makePatient(db, { createdBy: owner.id });
      const fee = { ...form(), lines: [] };
      const { billId } = await bookVisit(db, owner, { ...visit(), patientId: id, fee });
      return addBillLines(db, actor, {
        ...{ requestId: randomUUID(), billId: billId! },
        ...{ lines: LINES.opd(), payments: cash(1_000) },
      });
    },
  ],
  [
    'a sale',
    ['pharmacy'],
    (actor) =>
      sellMedicines(db, actor, {
        ...{ ...form(), patientId, expectedTotalPaise: 10_000 },
        lines: [{ medicineId, qty: 10 }],
      }),
  ],
  ['a lab bill', ['lab'], (actor) => makeBill(actor, 'lab')],
  [
    'a payment on an OPD bill',
    ['front_desk'],
    async (actor) => payOn(actor, (await makeBill(owner, 'opd')).billId),
  ],
  [
    'a payment on a pharmacy bill',
    ['front_desk', 'pharmacy'],
    async (actor) => payOn(actor, (await makeBill(owner, 'pharmacy')).billId),
  ],
  [
    'a payment on a lab bill',
    ['front_desk', 'lab'],
    async (actor) => payOn(actor, (await makeBill(owner, 'lab')).billId),
  ],
];

/** What the money of this patient comes to, to show that a refusal left it alone. */
const moneyOf = async () => ({
  bills: await db.$count(bills, eq(bills.patientId, patientId)),
  payments: await db.$count(payments, eq(payments.patientId, patientId)),
});

describe.each(WAYS)('%s', (_, desks, run) => {
  test('is made by its own desks while the staff make bills', async () => {
    for (const desk of DESKS) {
      const made = run(open[desk]);
      if (desks.includes(desk)) await expect(made).resolves.toBeTruthy();
      else await expect(made).rejects.toThrow(ForbiddenError);
    }
  });

  test('is made by nobody but the owner behind the lock', async () => {
    for (const desk of DESKS) {
      const refused = await run(locked[desk]).catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(ForbiddenError);
      if (desks.includes(desk)) {
        expect((refused as Error).message).toBe(OWNER_ONLY_MESSAGE);
      }
    }
    await expect(run(owner)).resolves.toBeTruthy();
  });
});

test('a refused fee leaves no visit, no bill and no money behind', async () => {
  const fee = { ...form(), lines: [] };
  await expect(bookVisit(db, locked.front_desk, { ...visit(), fee })).rejects.toThrow(
    OWNER_ONLY_MESSAGE
  );
  expect(await db.$count(appointments, eq(appointments.patientId, patientId))).toBe(0);
  expect(await moneyOf()).toEqual({ bills: 0, payments: 0 });

  // Without the fee the same visit is booked.
  const { billId } = await bookVisit(db, locked.front_desk, { ...visit(), fee: null });
  expect(billId).toBeNull();
});

test('a payment that was sent twice is refused as well once the lock is on', async () => {
  const { billId } = await makeBill(owner, 'opd');
  const once = {
    ...{ requestId: randomUUID(), billId, amountPaise: 500 },
    mode: 'cash' as const,
  };
  await recordPayment(db, open.front_desk, once);
  await expect(recordPayment(db, locked.front_desk, once)).rejects.toThrow(
    OWNER_ONLY_MESSAGE
  );
  expect((await moneyOf()).payments).toBe(2);
});

test.each<[Type, Desk[]]>([
  ['opd', ['front_desk']],
  ['pharmacy', ['front_desk', 'pharmacy']],
  ['lab', ['front_desk', 'lab']],
])(
  'behind the lock an %s bill is still opened, printed and shared',
  async (type, own) => {
    const { billId } = await makeBill(owner, type);
    const [receipt] = (await getBill(db, owner, billId)).payments;
    for (const desk of own) {
      expect((await getBill(db, locked[desk], billId)).bill.id).toBe(billId);
      expect((await getPayment(db, locked[desk], receipt!.id)).billType).toBe(type);
      expect((await createShareLink(db, locked[desk], billId)).url).toContain('/r/');
    }
  }
);

test.each(DESKS)(
  'giving money back or changing it is never for the %s, locked or not',
  async (desk) => {
    const { billId } = await makeBill(owner, 'opd');
    const [payment] = (await getBill(db, owner, billId)).payments;
    const reason = 'Mistake';
    for (const actor of [open[desk], locked[desk]]) {
      const attempts = [
        () => cancelBill(db, actor, { billId, reason, refundMode: 'cash' }),
        () =>
          refundPayment(db, actor, {
            ...{ requestId: randomUUID(), billId, reason },
            ...{ mode: 'cash', amountPaise: 100 },
          }),
        () =>
          correctPaymentMode(db, actor, { paymentId: payment!.id, mode: 'upi', reason }),
      ];
      for (const attempt of attempts) {
        await expect(attempt()).rejects.toBeInstanceOf(ForbiddenError);
      }
    }
  }
);

describe('the IPD behind the lock', () => {
  test('goes on for the front desk, from the admission to the last payment', async () => {
    const desk = locked.front_desk;
    const { admissionId } = await admitPatient(db, desk, { patientId, doctorId });
    await addCharge(db, desk, { admissionId, serviceId: room, qty: 2 });
    const deposit = {
      ...{ requestId: randomUUID(), admissionId, amountPaise: 100_000 },
      mode: 'cash' as const,
    };
    await recordPayment(db, desk, deposit);
    // From the pharmacy, where now only the owner puts a bill on the account.
    await makeBill(owner, 'pharmacy', { onIpdAccount: true });
    await expect(
      makeBill(locked.pharmacy, 'pharmacy', { onIpdAccount: true })
    ).rejects.toThrow(OWNER_ONLY_MESSAGE);

    const { billId } = await dischargeAndBill(db, desk, {
      ...{ requestId: randomUUID(), admissionId, discountPaise: 0 },
      payments: cash(150_000),
    });
    await recordPayment(db, desk, {
      ...{ requestId: randomUUID(), billId, mode: 'upi', amountPaise: 60_000 },
    });
    const { bill } = await getBill(db, desk, billId);
    // The medicines are paid with the final bill, which is IPD work.
    expect(bill).toMatchObject({ totalPaise: 310_000, balancePaise: 0 });
  });

  test('never settles an older bill, which follows its own rule', async () => {
    const old = await makeBill(owner, 'opd');
    const { admissionId } = await admitPatient(db, locked.front_desk, {
      ...{ patientId, doctorId },
    });
    await addCharge(db, locked.front_desk, { admissionId, serviceId: room, qty: 1 });
    const { billId } = await dischargeAndBill(db, locked.front_desk, {
      ...{ requestId: randomUUID(), admissionId, discountPaise: 0 },
      payments: cash(150_000),
    });
    expect((await getBill(db, owner, billId)).items).toHaveLength(1);
    expect((await getBill(db, owner, old.billId)).bill.balancePaise).toBe(49_000);
    await expect(payOn(locked.front_desk, old.billId)).rejects.toThrow(
      OWNER_ONLY_MESSAGE
    );
  });
});

describe('the log', () => {
  const lastId = async () =>
    (await db.select({ id: max(auditLog.id) }).from(auditLog))[0]!.id ?? 0;
  /** What this wrote into the log, all of it. */
  async function logOf(change: () => Promise<unknown>) {
    const before = await lastId();
    await change();
    const rows = await db
      .select()
      .from(auditLog)
      .where(gt(auditLog.id, before))
      .orderBy(asc(auditLog.id));
    return rows.map(({ userId, action, entity, entityId, detail }) => ({
      ...{ userId, action, entity, entityId, detail },
    }));
  }
  const newest = async (table: typeof bills | typeof payments) =>
    (await db.select({ id: max(table.id) }).from(table))[0]!.id;

  test.each(['opd', 'pharmacy', 'lab'] as const)(
    'has a new %s bill once, with who made it and what was paid at once',
    async (type) => {
      const totalPaise = { opd: 50_000, pharmacy: 10_000, lab: 30_000 }[type] - 500;
      const entries = await logOf(() =>
        createBill(db, owner, {
          ...{ ...form(), type, patientId, lines: LINES[type]() },
          ...{ discountPaise: 500, discountReason: 'Known to the family' },
        })
      );
      expect(entries).toEqual([
        {
          ...{ userId: owner.id, action: 'bill.create', entity: 'bill' },
          entityId: await newest(bills),
          detail: { type, totalPaise, discountPaise: 500, paidPaise: 1_000 },
        },
      ]);
    }
  );

  test('has a form that was sent twice once', async () => {
    const twice = { ...form(), type: 'opd' as const, patientId, lines: LINES.opd() };
    const billed = await logOf(async () => {
      await createBill(db, owner, twice);
      await createBill(db, owner, twice);
    });
    expect(billed.map(({ action }) => action)).toEqual(['bill.create']);
    const billId = (await newest(bills))!;
    const requestId = randomUUID();
    const payment = { requestId, billId, mode: 'cash', amountPaise: 700 } as const;
    const paid = await logOf(async () => {
      await recordPayment(db, owner, payment);
      await recordPayment(db, owner, payment);
    });
    expect(paid.map(({ action }) => action)).toEqual(['payment.take']);
  });

  test('has nothing of a bill that was not saved', async () => {
    const entries = await logOf(() =>
      createBill(db, owner, {
        ...{ ...form(), type: 'opd', patientId, lines: LINES.opd() },
        payments: cash(9_999_999),
      }).catch(() => null)
    );
    expect(entries).toEqual([]);
  });

  test('has a payment on a bill, also on a final one, and never as a deposit', async () => {
    const desk = open.front_desk;
    const { admissionId } = await admitPatient(db, desk, { patientId, doctorId });
    await addCharge(db, desk, { admissionId, serviceId: room, qty: 1 });
    const final = await dischargeAndBill(db, desk, {
      ...{ requestId: randomUUID(), admissionId, discountPaise: 0, payments: [] },
    });
    for (const { billId } of [await makeBill(owner, 'opd'), final]) {
      expect(await logOf(() => payOn(desk, billId))).toEqual([
        {
          ...{ userId: desk.id, action: 'payment.take', entity: 'payment' },
          entityId: await newest(payments),
          detail: { billId, mode: 'upi', amountPaise: 2_000 },
        },
      ]);
    }
  });

  test('has every step of a stay once', async () => {
    const desk = locked.front_desk;
    const { id: userId } = desk;
    let admissionId = 0;
    const admitted = await logOf(async () => {
      ({ admissionId } = await admitPatient(db, desk, { patientId, doctorId }));
    });
    const stay = { userId, entity: 'admission', entityId: admissionId };
    expect(admitted).toEqual([{ ...stay, action: 'admission.create', detail: {} }]);

    let chargeId = 0;
    const charged = await logOf(async () => {
      const charge = { admissionId, serviceId: room, qty: 2 };
      ({ chargeId } = await addCharge(db, desk, charge));
    });
    expect(charged).toEqual([
      {
        ...{ userId, action: 'charge.add', entity: 'admission_charge' },
        ...{ entityId: chargeId, detail: { admissionId, amountPaise: 300_000 } },
      },
    ]);

    await db
      .update(admissionCharges)
      .set({ chargedOn: istDate(new Date(Date.now() - 86_400_000)) })
      .where(eq(admissionCharges.id, chargeId));
    const { newestChargeId } = (await lastDayCharges(db, desk, admissionId))!;
    const repeated = await logOf(() =>
      repeatCharges(db, desk, { admissionId, newestChargeId, chargeIds: [chargeId] })
    );
    expect(repeated).toEqual([
      { ...stay, action: 'charge.repeat', detail: { count: 1 } },
    ]);

    const deposit = { admissionId, mode: 'card', amountPaise: 100_000 } as const;
    const deposited = await logOf(() =>
      recordPayment(db, desk, { requestId: randomUUID(), ...deposit })
    );
    expect(deposited).toEqual([
      {
        ...{ userId, action: 'payment.take', entity: 'payment' },
        ...{ entityId: await newest(payments), detail: deposit },
      },
    ]);

    let billId = 0;
    const discharged = await logOf(async () => {
      ({ billId } = await dischargeAndBill(db, desk, {
        ...{ requestId: randomUUID(), admissionId, discountPaise: 0 },
        payments: cash(200_000),
      }));
    });
    const paid = { discountPaise: 0, paidPaise: 300_000 };
    expect(discharged).toEqual([
      {
        ...{ userId, action: 'bill.create', entity: 'bill', entityId: billId },
        detail: { type: 'ipd', totalPaise: 600_000, ...paid },
      },
      { ...stay, action: 'admission.discharge', detail: { billId } },
    ]);
  });
});
