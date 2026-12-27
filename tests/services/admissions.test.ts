import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  admissionCharges,
  admissions,
  auditLog,
  bills,
  doctors,
  services,
} from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ConflictError, ForbiddenError } from '@/domain/errors';
import {
  addCharge,
  admitPatient,
  dischargeAndBill,
  getAdmission,
  getOpenAdmission,
  lastDayCharges,
  listAdmitted,
  listDischarged,
  removeCharge,
  repeatCharges,
  updateStay,
} from '@/services/admissions';
import {
  cancelBill,
  createBill,
  getBill,
  type PaymentInput,
  recordPayment,
  refundPayment,
} from '@/services/bills';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makeService,
  updateSettings,
} from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let lab: Actor;
let doctorId: number;
let room: number;
let visit: number;
let medicineId: number;
let testId: number;
let patientId: number;
let admissionId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  doctorId = (await makeDoctor(db, { name: 'Dr Stay' })).id;
  room = (await makeService(db, { name: 'Room', dept: 'ipd', pricePaise: 150_000 })).id;
  const fee = { name: 'Doctor visit', dept: 'ipd', isDoctorFee: true } as const;
  visit = (await makeService(db, { ...fee, pricePaise: 70_000 })).id;
  testId = (await makeService(db, { dept: 'lab', pricePaise: 30_000 })).id;
  medicineId = (await makeMedicine(db)).id;
  await makeBatch(db, { medicineId, createdBy: owner.id, qtyOnHand: 100_000 });
});
afterAll(() => testDb.close());
beforeEach(async () => {
  patientId = (await makePatient(db, { createdBy: front.id })).id;
  ({ admissionId } = await admitPatient(db, front, { patientId, doctorId, room: '5' }));
});

const deposit = (amountPaise: number) =>
  recordPayment(db, front, {
    requestId: randomUUID(),
    admissionId,
    mode: 'cash',
    amountPaise,
  });
/** Rs 10 a unit. */
const medicines = (qty: number) =>
  createBill(db, pharm, {
    requestId: randomUUID(),
    type: 'pharmacy',
    patientId,
    prescriberName: 'Dr Stay',
    onIpdAccount: true,
    lines: [{ kind: 'medicine', medicineId, qty }],
    discountPaise: 0,
    payments: [],
  });
const discharge = (
  values: {
    requestId?: string;
    discountPaise?: number;
    discountReason?: string;
    payments?: PaymentInput[];
  } = {}
) =>
  dischargeAndBill(db, front, {
    requestId: randomUUID(),
    admissionId,
    discountPaise: 0,
    payments: [],
    ...values,
  });
const roomDays = (qty: number) =>
  addCharge(db, front, { admissionId, serviceId: room, qty });

describe('admitting', () => {
  test('gives an admission number and a place on the list', async () => {
    const { admission, patient, doctorName } = await getAdmission(db, front, admissionId);
    expect(admission).toMatchObject({ status: 'admitted', room: '5', days: 1 });
    expect(admission.ipNo).toMatch(/^ADM\/\d\d-\d\d\/\d{6}$/);
    expect([patient.id, doctorName]).toEqual([patientId, 'Dr Stay']);
    expect((await listAdmitted(db, front)).map((row) => row.id)).toContain(admissionId);
  });

  test('refuses a second open stay, also when both come at once', async () => {
    await expect(admitPatient(db, front, { patientId, doctorId })).rejects.toThrow(
      /^This patient is already admitted \(ADM\//
    );
    const other = await makePatient(db, { createdBy: front.id });
    const both = await Promise.allSettled(
      [1, 2].map(() => admitPatient(db, front, { patientId: other.id, doctorId }))
    );
    expect(both.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  test('checks the doctor and the phone number of the attendant', async () => {
    const other = await makePatient(db, { createdBy: front.id });
    const gone = await makeDoctor(db, { isActive: false });
    const input = { patientId: other.id, doctorId };
    await expect(
      admitPatient(db, front, { ...input, doctorId: gone.id })
    ).rejects.toMatchObject({ field: 'doctorId' });
    await expect(
      admitPatient(db, front, { ...input, attendantPhone: '12345' })
    ).rejects.toMatchObject({ field: 'attendantPhone' });
  });

  test('counts the days in India', async () => {
    const admittedAt = new Date('2026-12-01T18:45:00Z'); // 2 December, 0:15 in India
    const dischargedAt = new Date('2026-12-04T18:15:00Z'); // 4 December, 23:45
    await db
      .update(admissions)
      .set({ admittedAt, dischargedAt })
      .where(eq(admissions.id, admissionId));
    expect((await getAdmission(db, front, admissionId)).admission.days).toBe(3);
  });
});

describe('charges', () => {
  test('take the price from the price list and add up', async () => {
    await roomDays(2);
    await addCharge(db, front, { admissionId, serviceId: visit, qty: 1, doctorId });
    await addCharge(db, front, {
      admissionId,
      description: ' Ambulance ',
      amountPaise: 80_050,
    });
    await deposit(500_000);
    const view = await getAdmission(db, front, admissionId);
    expect(view.charges.map((c) => [c.description, c.amountPaise])).toEqual([
      ['Room', 300_000],
      ['Doctor visit, Dr Stay', 70_000],
      ['Ambulance', 80_050],
    ]);
    const money = { totalPaise: 450_100, balancePaise: -49_900 };
    expect(view).toMatchObject({
      running: { totalPaise: money.totalPaise },
      depositsPaise: 500_000,
      balancePaise: money.balancePaise,
    });
    const listed = (await listAdmitted(db, front)).find((row) => row.id === admissionId);
    expect(listed!.money).toEqual(money);
  });

  test('need a doctor for a doctor fee, and keep none for the rest', async () => {
    await expect(
      addCharge(db, front, { admissionId, serviceId: visit, qty: 1 })
    ).rejects.toMatchObject({ field: 'doctorId' });
    await addCharge(db, front, { admissionId, serviceId: room, qty: 1, doctorId });
    expect((await getAdmission(db, front, admissionId)).charges[0]!.doctorId).toBeNull();
  });

  test('refuse a wrong quantity, a service of another desk and an empty item', async () => {
    for (const qty of [0, 1.5, 10_000]) {
      await expect(roomDays(qty)).rejects.toMatchObject({ field: 'qty' });
    }
    await expect(
      addCharge(db, front, { admissionId, serviceId: testId, qty: 1 })
    ).rejects.toMatchObject({ field: 'serviceId' });
    await expect(
      addCharge(db, front, { admissionId, description: ' ', amountPaise: 100 })
    ).rejects.toMatchObject({ field: 'description' });
    await expect(
      addCharge(db, front, { admissionId, description: 'Gift', amountPaise: 0 })
    ).rejects.toMatchObject({ field: 'amount' });
  });

  test('are removed with a reason, once, and leave the bill but not the record', async () => {
    const { chargeId } = await roomDays(3);
    await roomDays(1);
    await expect(
      removeCharge(db, front, { chargeId, reason: ' ' })
    ).rejects.toMatchObject({ field: 'reason' });
    await removeCharge(db, front, { chargeId, reason: 'Typed twice' });
    await expect(
      removeCharge(db, front, { chargeId, reason: 'Again' })
    ).rejects.toBeInstanceOf(ConflictError);

    const view = await getAdmission(db, front, admissionId);
    expect(view.running.totalPaise).toBe(150_000);
    expect(view.charges[0]).toMatchObject({
      removeReason: 'Typed twice',
      removedByName: front.name,
    });
    const logged = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'charge.remove'), eq(auditLog.entityId, chargeId)));
    expect(logged).toMatchObject([
      { action: 'charge.remove', detail: { admissionId, amountPaise: 450_000 } },
    ]);
    const { bill, items } = await getBill(db, front, (await discharge()).billId);
    expect([items.length, bill.totalPaise]).toEqual([1, 150_000]);
  });
});

describe('the charges of the last day', () => {
  const inDays = (days: number) => istDate(new Date(Date.now() + days * 86_400_000));
  /** As if everything charged until now was charged some days ago. */
  const moveTo = (days: number) =>
    db
      .update(admissionCharges)
      .set({ chargedOn: inDays(days) })
      .where(
        and(
          eq(admissionCharges.admissionId, admissionId),
          eq(admissionCharges.chargedOn, inDays(0))
        )
      );
  const last = async () => (await lastDayCharges(db, front, admissionId))!;
  const repeat = async (
    { newestChargeId, items }: Awaited<ReturnType<typeof last>>,
    chargeIds = items.map((item) => item.chargeId)
  ) => repeatCharges(db, front, { admissionId, newestChargeId, chargeIds });
  const chargedToday = async () =>
    (await getAdmission(db, front, admissionId)).charges
      .filter((charge) => charge.chargedOn === inDays(0))
      .map((charge) => [charge.description, charge.qty, charge.amountPaise]);

  test('are the newest ones before today that were not removed', async () => {
    await roomDays(1);
    expect(await lastDayCharges(db, front, admissionId)).toBeNull();
    await moveTo(-4);
    await roomDays(2);
    await moveTo(-2);
    const { chargeId } = await roomDays(3);
    await moveTo(-1);
    expect(await last()).toMatchObject({ day: inDays(-1), items: [{ qty: 3 }] });
    await removeCharge(db, front, { chargeId, reason: 'Wrong' });
    expect(await last()).toMatchObject({ day: inDays(-2), items: [{ qty: 2 }] });
  });

  test('are added again at the prices of today, only the ticked ones', async () => {
    const nursing = { name: 'Nursing', dept: 'ipd', pricePaise: 40_000 } as const;
    const { id: serviceId } = await makeService(db, nursing);
    await addCharge(db, front, { admissionId, serviceId, qty: 2 });
    await addCharge(db, front, { admissionId, serviceId: visit, qty: 1, doctorId });
    await addCharge(db, front, { admissionId, description: 'Food', amountPaise: 9_000 });
    await roomDays(1);
    await moveTo(-1);
    await db
      .update(services)
      .set({ pricePaise: 50_000 })
      .where(eq(services.id, serviceId));

    const offer = await last();
    expect(offer.items.map((item) => item.amountPaise)).toEqual([
      100_000, 70_000, 9_000, 150_000,
    ]);
    const ids = offer.items.map((item) => item.chargeId).slice(0, 3);
    expect(await repeat(offer, ids)).toEqual({ count: 3, amountPaise: 179_000 });
    expect(await chargedToday()).toEqual([
      ['Nursing', 2, 100_000],
      ['Doctor visit, Dr Stay', 1, 70_000],
      ['Food', 1, 9_000],
    ]);
    // The share of the doctor hangs on this.
    const { charges } = await getAdmission(db, front, admissionId);
    expect(charges.at(-2)!.doctorId).toBe(doctorId);
    expect((await last()).items.map((item) => item.isAddedToday)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  test('are added once by a double click, and not on top of an unseen charge', async () => {
    await roomDays(1);
    await moveTo(-1);
    const offer = await last();
    const both = await Promise.allSettled([repeat(offer), repeat(offer)]);
    expect(both.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(repeat(offer)).rejects.toBeInstanceOf(ConflictError);
    expect(await chargedToday()).toHaveLength(1);
    // Having seen it, the user may still want it twice.
    await repeat(await last());
    expect(await chargedToday()).toHaveLength(2);
  });

  test('count one of two alike as added when one was', async () => {
    await roomDays(1);
    await roomDays(1);
    await moveTo(-1);
    await roomDays(1);
    expect((await last()).items.map((item) => item.isAddedToday)).toEqual([true, false]);
  });

  test('leave out what is off the price list or has lost its doctor', async () => {
    const gone = await makeService(db, { dept: 'ipd' });
    const leaving = await makeDoctor(db);
    await addCharge(db, front, { admissionId, serviceId: gone.id, qty: 1 });
    await addCharge(db, front, {
      admissionId,
      serviceId: visit,
      qty: 1,
      doctorId: leaving.id,
    });
    await moveTo(-1);
    await db.update(services).set({ isActive: false }).where(eq(services.id, gone.id));
    await db.update(doctors).set({ isActive: false }).where(eq(doctors.id, leaving.id));
    const offer = await last();
    expect(offer.items.map((item) => item.problem)).toEqual([
      'No longer on the price list.',
      'Add this one by hand and choose the doctor.',
    ]);
    await expect(repeat(offer)).rejects.toBeInstanceOf(ConflictError);
    await expect(repeat(offer, [])).rejects.toThrow('Tick at least one charge.');
  });

  test('of another stay, or after discharge, are refused', async () => {
    await roomDays(1);
    await moveTo(-1);
    const offer = await last();
    const other = await makePatient(db, { createdBy: front.id });
    const { admissionId: elsewhere } = await admitPatient(db, front, {
      patientId: other.id,
      doctorId,
    });
    const chargeIds = offer.items.map((item) => item.chargeId);
    await expect(
      repeatCharges(db, front, { ...offer, admissionId: elsewhere, chargeIds })
    ).rejects.toBeInstanceOf(ConflictError);
    await discharge();
    await expect(repeat(offer)).rejects.toThrow(/^This patient is already discharged/);
  });
});

describe('correcting a stay', () => {
  test('changes the room, doctor and attendant, and is logged', async () => {
    const other = await makeDoctor(db, { name: 'Dr Other' });
    await updateStay(db, front, {
      admissionId,
      doctorId: other.id,
      room: ' 12 ',
      attendantName: 'Vijay',
      attendantPhone: '9876543210',
    });
    const { admission, doctorName } = await getAdmission(db, front, admissionId);
    expect(doctorName).toBe('Dr Other');
    expect(admission).toMatchObject({
      room: '12',
      attendantName: 'Vijay',
      attendantPhone: '9876543210',
    });
    const logged = await db
      .select()
      .from(auditLog)
      .where(
        and(eq(auditLog.action, 'admission.update'), eq(auditLog.entityId, admissionId))
      );
    expect(logged).toMatchObject([
      { action: 'admission.update', userId: front.id, detail: { doctorId: other.id } },
    ]);
  });

  test('keeps a doctor who has left, but takes no other such doctor', async () => {
    const leaving = await makeDoctor(db);
    await updateStay(db, front, { admissionId, doctorId: leaving.id });
    await db.update(doctors).set({ isActive: false }).where(eq(doctors.id, leaving.id));
    await updateStay(db, front, { admissionId, doctorId: leaving.id, room: '7' });
    await updateStay(db, front, { admissionId, doctorId, room: '7' });
    await expect(
      updateStay(db, front, { admissionId, doctorId: leaving.id })
    ).rejects.toMatchObject({ field: 'doctorId' });
    await expect(
      updateStay(db, front, { admissionId, doctorId, attendantPhone: '12' })
    ).rejects.toMatchObject({ field: 'attendantPhone' });
  });

  test('is refused after discharge', async () => {
    await roomDays(1);
    await discharge();
    await expect(
      updateStay(db, front, { admissionId, doctorId, room: '9' })
    ).rejects.toThrow(/^This patient is already discharged/);
    expect((await getAdmission(db, front, admissionId)).admission.room).toBe('5');
  });
});

describe('discharge', () => {
  test('puts charges, account bills and deposits on one final bill', async () => {
    await roomDays(2); // 3,000
    await addCharge(db, front, { admissionId, serviceId: visit, qty: 2, doctorId }); // 1,400
    await addCharge(db, front, { admissionId, description: 'Food', amountPaise: 20_000 });
    await deposit(100_000);
    await deposit(50_000);
    const linked = await medicines(20); // 200
    const cancelled = await medicines(5);
    await cancelBill(db, owner, { billId: cancelled.billId, reason: 'Not needed' });
    await db.update(doctors).set({ shareBp: 6500 }).where(eq(doctors.id, doctorId));

    const { billId, billNo } = await discharge({
      payments: [{ mode: 'upi', amountPaise: 100_000 }],
    });
    expect(billNo).toMatch(/^IPD\//);
    const { bill, items, payments, doctor } = await getBill(db, front, billId);
    expect(bill).toMatchObject({
      admissionId,
      totalPaise: 480_000,
      paidPaise: 250_000,
      balancePaise: 230_000,
    });
    expect(doctor!.id).toBe(doctorId);
    expect(payments).toHaveLength(3);
    expect(items.map((i) => [i.kind, i.description, i.amountPaise, i.shareBp])).toEqual([
      ['service', 'Room', 300_000, null],
      ['service', 'Doctor visit, Dr Stay', 140_000, 6500],
      ['custom', 'Food', 20_000, null],
      ['linked_bill', `Pharmacy bill ${linked.billNo}`, 20_000, null],
    ]);

    const stay = await getAdmission(db, front, admissionId);
    expect(stay.admission).toMatchObject({ status: 'discharged', finalBillId: billId });
    expect(stay.finalBill).toMatchObject({ billNo, balancePaise: 230_000 });
    const [listed] = await listDischarged(db, front, { limit: 1 });
    expect(listed).toMatchObject({ id: admissionId, bill: { id: billId } });
    expect(listed!.dischargedAt).toBeInstanceOf(Date);
    expect((await listAdmitted(db, front)).map((r) => r.id)).not.toContain(admissionId);
    expect(await getOpenAdmission(db, front, patientId)).toBeNull();
  });

  test('leaves account bills out of the discount', async () => {
    await roomDays(1); // 1,500
    await medicines(100); // 1,000
    await expect(
      discharge({ discountPaise: 160_000, discountReason: 'Staff' })
    ).rejects.toMatchObject({ field: 'discount' });
    const { billId } = await discharge({
      discountPaise: 50_000,
      discountReason: 'Staff',
    });
    const { bill, items } = await getBill(db, front, billId);
    expect(items.map((item) => item.discountPaise)).toEqual([50_000, 0]);
    expect(bill.totalPaise).toBe(200_000);
  });

  test('refuses a payment above what is left after the deposits', async () => {
    await roomDays(1);
    await deposit(100_000);
    await expect(
      discharge({ payments: [{ mode: 'card', amountPaise: 50_001 }] })
    ).rejects.toThrow('Amount is more than the balance due (₹500).');
    expect((await getAdmission(db, front, admissionId)).admission.status).toBe(
      'admitted'
    );
  });

  test('shows a refund due when the deposits are more than the bill', async () => {
    await roomDays(1);
    await deposit(200_000);
    const { billId } = await discharge();
    expect((await getBill(db, front, billId)).bill.balancePaise).toBe(-50_000);
    const refund = { requestId: randomUUID(), billId, mode: 'cash' as const };
    await refundPayment(db, owner, { ...refund, amountPaise: 50_000, reason: 'Left' });
    expect((await getBill(db, front, billId)).bill.balancePaise).toBe(0);
  });

  test('needs something to bill', async () => {
    await deposit(10_000);
    await expect(discharge()).rejects.toThrow('There is nothing to bill yet.');
    await medicines(1);
    await expect(discharge()).resolves.toHaveProperty('billNo');
  });

  test('makes one bill for a form that is sent twice', async () => {
    await roomDays(1);
    const requestId = randomUUID();
    const [first, second] = await Promise.all([
      discharge({ requestId }),
      discharge({ requestId }),
    ]);
    expect(second).toEqual(first);
    await expect(discharge()).rejects.toThrow('This patient is already discharged.');
    expect(await db.$count(bills, eq(bills.admissionId, admissionId))).toBe(1);
  });

  test('has every charge that was accepted while it ran', async () => {
    await roomDays(1);
    const results = await Promise.allSettled([
      ...Array.from({ length: 4 }, () => roomDays(1)),
      discharge(),
      ...Array.from({ length: 4 }, () => roomDays(1)),
      medicines(1),
    ]);
    for (const result of results) {
      if (result.status === 'rejected') {
        expect(result.reason).toBeInstanceOf(ConflictError);
      }
    }
    const { admission, charges, accountBills } = await getAdmission(
      db,
      front,
      admissionId
    );
    const { items } = await getBill(db, front, admission.finalBillId!);
    expect(items).toHaveLength(charges.length + accountBills.length);
  });

  test('closes the stay for charges and deposits', async () => {
    const { chargeId } = await roomDays(1);
    await discharge();
    const closed = /^This patient is already discharged/;
    await expect(roomDays(1)).rejects.toThrow(closed);
    await expect(removeCharge(db, front, { chargeId, reason: 'Late' })).rejects.toThrow(
      closed
    );
    await expect(deposit(100)).rejects.toThrow(closed);
    expect(
      await db.$count(admissionCharges, eq(admissionCharges.admissionId, admissionId))
    ).toBe(1);
  });

  test('is undone when the owner cancels the final bill', async () => {
    await roomDays(1);
    await deposit(100_000);
    const linked = await medicines(10);
    const final = await discharge({ payments: [{ mode: 'cash', amountPaise: 60_000 }] });
    await expect(
      cancelBill(db, owner, { billId: linked.billId, reason: 'Wrong' })
    ).rejects.toThrow('Cancel the IPD final bill first.');

    await cancelBill(db, owner, { billId: final.billId, reason: 'Forgot a charge' });
    const stay = await getAdmission(db, front, admissionId);
    expect(stay).toMatchObject({
      admission: { status: 'admitted', finalBillId: null },
      depositsPaise: 160_000,
      balancePaise: 0,
      finalBill: null,
    });
    await roomDays(1);
    const again = await discharge();
    const { bill, items } = await getBill(db, front, again.billId);
    expect([items.length, bill.totalPaise, bill.paidPaise]).toEqual([
      3, 310_000, 160_000,
    ]);
  });

  test('takes tax out of charges only when the clinic has a GST number', async () => {
    const suite = { name: 'Suite', dept: 'ipd', gstRateBp: 500 } as const;
    const { id } = await makeService(db, { ...suite, pricePaise: 630_000 });
    await addCharge(db, front, { admissionId, serviceId: id, qty: 1 });
    expect((await getAdmission(db, front, admissionId)).running.taxPaise).toBe(0);
    await updateSettings(db, { clinicGstin: '27ABCDE1234F1Z5' });
    try {
      const { running } = await getAdmission(db, front, admissionId);
      const { bill } = await getBill(db, front, (await discharge()).billId);
      expect([running.taxPaise, bill.taxPaise]).toEqual([30_000, 30_000]);
    } finally {
      await updateSettings(db, { clinicGstin: null });
    }
  });
});

test('pharmacy and lab see who is admitted, without money, and nothing else', async () => {
  const { chargeId } = await roomDays(1);
  for (const actor of [pharm, lab]) {
    const rows = await listAdmitted(db, actor);
    expect(rows.find((row) => row.id === admissionId)!.money).toBeNull();
    expect(await getOpenAdmission(db, actor, patientId)).toMatchObject({
      id: admissionId,
      room: '5',
    });
    const refused = [
      () => listDischarged(db, actor, { limit: 1 }),
      () => getAdmission(db, actor, admissionId),
      () => admitPatient(db, actor, { patientId, doctorId }),
      () => addCharge(db, actor, { admissionId, serviceId: room, qty: 1 }),
      () => removeCharge(db, actor, { chargeId, reason: 'x' }),
      () => lastDayCharges(db, actor, admissionId),
      () =>
        repeatCharges(db, actor, {
          admissionId,
          newestChargeId: chargeId,
          chargeIds: [chargeId],
        }),
      () => updateStay(db, actor, { admissionId, doctorId }),
      () =>
        dischargeAndBill(db, actor, {
          requestId: randomUUID(),
          admissionId,
          discountPaise: 0,
          payments: [],
        }),
    ];
    for (const call of refused)
      await expect(call()).rejects.toBeInstanceOf(ForbiddenError);
  }
});
