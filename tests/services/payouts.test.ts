import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { auditSentence } from '@/app/(app)/reports/audit/sentence';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { auditLog, doctors, payoutHeads, payoutSplitRows } from '@/db/schema';
import { istDate } from '@/domain/dates';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/errors';
import {
  addCharge,
  admitPatient,
  dischargeAndBill,
  getAdmission,
  removeCharge,
} from '@/services/admissions';
import { stayTotals } from '@/services/admissions/views';
import { cancelBill, createBill } from '@/services/bills';
import {
  createPayoutHead,
  listPayoutHeads,
  payoutSplits,
  removePayoutSplit,
  savePayoutSplit,
  setPayoutHeadActive,
  updatePayoutHead,
} from '@/services/payouts';
import { auditTrail, dayEnd, doctorWise } from '@/services/reports';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
} from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let lab: Actor;
let doctor: Actor;
let doctorId: number;
let otherDoctorId: number;
let medicineId: number;
let surgeon: number;
let anaesthetist: number;
let rental: number;
let patientId: number;
let admissionId: number;
let chargeId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  doctor = await makeActor(db, 'doctor');
  doctorId = (await makeDoctor(db, { name: 'Dr Knife' })).id;
  otherDoctorId = (await makeDoctor(db, { name: 'Dr Second' })).id;
  medicineId = (await makeMedicine(db)).id;
  await makeBatch(db, { medicineId, createdBy: owner.id, qtyOnHand: 100_000 });
  const heads = await listPayoutHeads(db, front);
  [surgeon, anaesthetist, rental] = heads.map(({ id }) => id) as [number, number, number];
});
afterAll(() => testDb.close());
/** A stay with Rs 45,000 charged. */
beforeEach(async () => {
  patientId = (await makePatient(db, { createdBy: front.id })).id;
  ({ admissionId } = await admitPatient(db, front, { patientId, doctorId }));
  ({ chargeId } = await charge(4_500_000));
});

const charge = (amountPaise: number) =>
  addCharge(db, front, { admissionId, description: 'Operation', amountPaise });
type Rows = Parameters<typeof savePayoutSplit>[2]['rows'];
/** Rs 28,000. */
const threeRows = (): Rows => [
  { headId: surgeon, doctorId, amountPaise: 2_000_000 },
  { headId: anaesthetist, amountPaise: 500_000 },
  { headId: rental, amountPaise: 300_000 },
];
const save = (rows: Rows = threeRows(), actor = front) =>
  savePayoutSplit(db, actor, { admissionId, rows });
const split = async (actor = front) =>
  (await payoutSplits(db, actor, [admissionId])).get(admissionId);
const discharge = (discountPaise = 0) =>
  dischargeAndBill(db, front, {
    ...{ requestId: randomUUID(), admissionId, discountPaise, payments: [] },
    discountReason: discountPaise ? 'Staff' : null,
  });
const isRefused = (message: string, field?: string) => {
  const error = new ValidationError(message, field);
  return expect.objectContaining({ name: error.name, message, field });
};
const ONLY_OWNER = 'Only the owner can change a saved payout split.';

test('a new clinic has three heads, and only the surgeon picks a doctor', async () => {
  const fresh = await createTestDb();
  try {
    const heads = await listPayoutHeads(fresh.db, front);
    expect(
      heads.map(({ name, picksDoctor, isActive }) => [name, picksDoctor, isActive])
    ).toEqual([
      ['Surgeon', true, true],
      ['Anaesthetist', false, true],
      ['Instrument rental', false, true],
    ]);
  } finally {
    await fresh.close();
  }
});

describe('entering', () => {
  test("the desk saves the rows, and the rest is the clinic's", async () => {
    expect(await split()).toBeUndefined();
    const before = Date.now();
    await save();
    const saved = (await split())!;
    expect(saved).toEqual({
      admissionId,
      rows: [
        {
          ...{ id: expect.any(Number), headId: surgeon, headName: 'Surgeon' },
          ...{ doctorId, doctorName: 'Dr Knife', amountPaise: 2_000_000 },
        },
        {
          ...{ id: expect.any(Number), headId: anaesthetist, headName: 'Anaesthetist' },
          ...{ doctorId: null, doctorName: null, amountPaise: 500_000 },
        },
        {
          ...{ id: expect.any(Number), headId: rental, headName: 'Instrument rental' },
          ...{ doctorId: null, doctorName: null, amountPaise: 300_000 },
        },
      ],
      ...{ rowsPaise: 2_800_000, billPaise: 4_500_000, isFinal: false },
      ...{ clinicPaise: 1_700_000, savedByName: front.name, savedAt: expect.any(Date) },
    });
    expect(saved.savedAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  test('rows above the bill are refused, and nothing is saved', async () => {
    const rows = [
      { headId: surgeon, doctorId, amountPaise: 5_000_000 },
      { headId: anaesthetist, amountPaise: 500_000 },
    ];
    await expect(save(rows)).rejects.toEqual(
      isRefused(
        'The rows add up to ₹55,000. That is more than the total so far of ₹45,000.'
      )
    );
    expect(await split()).toBeUndefined();
    await discharge();
    await expect(save(rows)).rejects.toEqual(
      isRefused('The rows add up to ₹55,000. That is more than the bill of ₹45,000.')
    );
    expect(await split()).toBeUndefined();
  });

  test('all of the bill may be shared out, but not one paisa more', async () => {
    await expect(save([{ headId: rental, amountPaise: 4_500_001 }])).rejects.toThrow(
      'The rows add up to ₹45,000.01.'
    );
    await save([{ headId: rental, amountPaise: 4_500_000 }]);
    expect((await split())!.clinicPaise).toBe(0);
  });

  test('needs 1 to 20 rows', async () => {
    await expect(save([])).rejects.toEqual(isRefused('Add at least one row.', 'rows'));
    const many = Array.from({ length: 21 }, () => ({ headId: rental, amountPaise: 100 }));
    await expect(save(many)).rejects.toEqual(isRefused('Use at most 20 rows.', 'rows'));
  });

  test.each([0, -100, 0.5, Number.NaN, 2 ** 53])(
    'refuses an amount of %s',
    async (amountPaise) => {
      await expect(
        save([
          { headId: rental, amountPaise: 100 },
          { headId: anaesthetist, amountPaise },
        ])
      ).rejects.toEqual(isRefused('Enter an amount above zero.', 'rows.1.amount'));
    }
  );

  test('refuses a head that is unknown or off the list', async () => {
    const gone = await createPayoutHead(db, owner, { name: 'Gone', picksDoctor: false });
    await setPayoutHeadActive(db, owner, { headId: gone, isActive: false });
    for (const headId of [gone, 999_999]) {
      await expect(save([{ headId, amountPaise: 100 }])).rejects.toEqual(
        isRefused('This head is no longer on the list.', 'rows.0.headId')
      );
    }
  });

  test('asks for a doctor of the list where the head picks one', async () => {
    for (const none of [undefined, null]) {
      await expect(
        save([{ headId: surgeon, doctorId: none, amountPaise: 100 }])
      ).rejects.toEqual(isRefused('Choose the doctor.', 'rows.0.doctorId'));
    }
    const left = await makeDoctor(db, { isActive: false });
    for (const unknown of [left.id, 999_999]) {
      await expect(
        save([{ headId: surgeon, doctorId: unknown, amountPaise: 100 }])
      ).rejects.toEqual(
        isRefused('This doctor is no longer on the list.', 'rows.0.doctorId')
      );
    }
  });

  test('keeps no doctor under another head', async () => {
    await save([{ headId: anaesthetist, doctorId, amountPaise: 100 }]);
    expect((await split())!.rows).toMatchObject([{ doctorId: null, doctorName: null }]);
  });

  test('takes a head twice only with different doctors', async () => {
    const twice = 'This is in the split already.';
    await expect(
      save([
        { headId: surgeon, doctorId, amountPaise: 100 },
        { headId: rental, amountPaise: 100 },
        { headId: surgeon, doctorId, amountPaise: 200 },
      ])
    ).rejects.toEqual(isRefused(twice, 'rows.2.headId'));
    // A doctor sent for a head that picks none does not make it another row.
    await expect(
      save([
        { headId: rental, amountPaise: 100 },
        { headId: rental, doctorId, amountPaise: 200 },
      ])
    ).rejects.toEqual(isRefused(twice, 'rows.1.headId'));
    await save([
      { headId: surgeon, doctorId, amountPaise: 100 },
      { headId: surgeon, doctorId: otherDoctorId, amountPaise: 200 },
    ]);
    expect((await split())!.rows.map((row) => row.doctorName)).toEqual([
      ...['Dr Knife', 'Dr Second'],
    ]);
  });

  test('needs a stay that is there', async () => {
    const input = { admissionId: 999_999, rows: threeRows() };
    await expect(savePayoutSplit(db, front, input)).rejects.toEqual(
      new NotFoundError('Admission not found.')
    );
  });

  // Several connections at once: shows a race only with TEST_DATABASE_URL.
  test('of four first saves at the same time only one is kept', async () => {
    const results = await Promise.allSettled([
      save(),
      save([{ headId: rental, amountPaise: 100 }]),
      save([{ headId: anaesthetist, amountPaise: 200 }]),
      save(),
    ]);
    const refused = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason] : []
    );
    expect(refused).toEqual(Array(3).fill(new ForbiddenError(ONLY_OWNER)));
    expect([2_800_000, 100, 200]).toContain((await split())!.rowsPaise);
  });
});

describe('a saved split', () => {
  test('is closed to the desk', async () => {
    await save();
    const other = [{ headId: rental, amountPaise: 100 }];
    await expect(save(other)).rejects.toEqual(new ForbiddenError(ONLY_OWNER));
    await expect(removePayoutSplit(db, front, { admissionId })).rejects.toBeInstanceOf(
      ForbiddenError
    );
    expect((await split())!.rowsPaise).toBe(2_800_000);
  });

  test('is changed and removed by the owner, and then the desk may enter one', async () => {
    await save();
    await save([{ headId: surgeon, doctorId, amountPaise: 2_500_000 }], owner);
    expect(await split()).toMatchObject({
      rows: [{ headName: 'Surgeon', amountPaise: 2_500_000 }],
      ...{ clinicPaise: 2_000_000, savedByName: owner.name },
    });
    await removePayoutSplit(db, owner, { admissionId });
    expect(await split()).toBeUndefined();
    await expect(removePayoutSplit(db, owner, { admissionId })).rejects.toEqual(
      new ConflictError('This stay has no payout split.')
    );
    await save();
    expect(await split()).toMatchObject({ savedByName: front.name });
  });

  test('a change that is refused leaves it as it was', async () => {
    await save();
    await expect(
      save([{ headId: rental, amountPaise: 9_000_000 }], owner)
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await split()).toMatchObject({
      rowsPaise: 2_800_000,
      savedByName: front.name,
    });
  });

  test('keeps a head and a doctor that have left, and takes them nowhere else', async () => {
    const headId = await createPayoutHead(db, owner, {
      ...{ name: 'Second surgeon', picksDoctor: true },
    });
    const leaving = await makeDoctor(db, { name: 'Dr Leaving' });
    const row = { headId, doctorId: leaving.id, amountPaise: 100 };
    await save([row]);
    await setPayoutHeadActive(db, owner, { headId, isActive: false });
    await db.update(doctors).set({ isActive: false }).where(eq(doctors.id, leaving.id));
    await save([{ ...row, amountPaise: 300 }], owner);
    expect((await split())!.rows).toMatchObject([
      { headName: 'Second surgeon', doctorName: 'Dr Leaving', amountPaise: 300 },
    ]);
    await removePayoutSplit(db, owner, { admissionId });
    await expect(save([row], owner)).rejects.toMatchObject({ field: 'rows.0.headId' });
  });
});

describe('measured against the bill', () => {
  /** What the split and the page of the stay say the stay comes to. */
  const billOf = async () => {
    const { billPaise, isFinal, clinicPaise, rowsPaise } = (await split())!;
    expect(clinicPaise).toBe(billPaise - rowsPaise);
    const { running, finalBill } = await getAdmission(db, front, admissionId);
    expect(billPaise).toBe((finalBill ?? running).totalPaise);
    return [billPaise, isFinal];
  };

  test('it follows charges, account bills, the discount and a cancelled bill', async () => {
    await save();
    await charge(150_050);
    expect(await billOf()).toEqual([4_650_100, false]); // to the rupee
    await createBill(db, pharm, {
      ...{ requestId: randomUUID(), type: 'pharmacy', patientId, onIpdAccount: true },
      ...{ prescriberName: 'Dr Knife', discountPaise: 0, payments: [] },
      lines: [{ kind: 'medicine', medicineId, qty: 20 }],
    });
    expect(await billOf()).toEqual([4_670_100, false]);
    const { billId } = await discharge(1_000_000);
    expect(await billOf()).toEqual([3_670_100, true]);
    await cancelBill(db, owner, { billId, reason: 'Forgot a charge' });
    expect(await billOf()).toEqual([4_670_100, false]);
  });

  test('rows above it hold up neither a removed charge nor the discharge', async () => {
    await charge(1_000_000);
    await save();
    await removeCharge(db, front, { chargeId, reason: 'Wrong' });
    expect(await split()).toMatchObject({ clinicPaise: -1_800_000, isFinal: false });
    await discharge();
    expect(await split()).toMatchObject({ clinicPaise: -1_800_000, isFinal: true });
  });

  test('a split can be entered after the discharge', async () => {
    await discharge(500_000);
    await save();
    expect(await split()).toMatchObject({ clinicPaise: 1_200_000, isFinal: true });
  });

  test('many stays are read at once, and those without a split are left out', async () => {
    await save();
    const first = admissionId;
    await discharge();
    const next = await makePatient(db, { createdBy: front.id });
    const open = await admitPatient(db, front, { patientId: next.id, doctorId });
    admissionId = open.admissionId;
    await charge(70_000);
    const ids = [first, admissionId];
    expect([...(await payoutSplits(db, front, ids)).keys()]).toEqual([first]);
    await save([{ headId: rental, amountPaise: 20_000 }]);
    const splits = await payoutSplits(db, front, ids);
    expect(splits.get(first)).toMatchObject({ clinicPaise: 1_700_000, isFinal: true });
    expect(splits.get(admissionId)).toMatchObject({ clinicPaise: 50_000 });
    expect(await stayTotals(db, ids)).toEqual(
      new Map([
        [first, { paise: 4_500_000, isFinal: true }],
        [admissionId, { paise: 70_000, isFinal: false }],
      ])
    );
    expect(await payoutSplits(db, front, [])).toEqual(new Map());
    expect(await stayTotals(db, [])).toEqual(new Map());
  });
});

describe('who may', () => {
  test('pharmacy, lab and doctor logins neither read nor write it', async () => {
    await save();
    for (const actor of [pharm, lab, doctor]) {
      for (const call of [
        () => payoutSplits(db, actor, [admissionId]),
        () => save(threeRows(), actor),
        () => removePayoutSplit(db, actor, { admissionId }),
        () => listPayoutHeads(db, actor),
      ]) {
        await expect(call()).rejects.toBeInstanceOf(ForbiddenError);
      }
    }
  });

  test('only the owner changes the list of heads', async () => {
    const before = await listPayoutHeads(db, front);
    for (const actor of [front, pharm, lab, doctor]) {
      for (const call of [
        () => createPayoutHead(db, actor, { name: 'Mine', picksDoctor: false }),
        () =>
          updatePayoutHead(db, actor, {
            headId: rental,
            name: 'Mine',
            picksDoctor: true,
          }),
        () => setPayoutHeadActive(db, actor, { headId: rental, isActive: false }),
      ]) {
        await expect(call()).rejects.toBeInstanceOf(ForbiddenError);
      }
    }
    expect(await listPayoutHeads(db, front)).toEqual(before);
  });
});

describe('the list of heads', () => {
  test('has each name once, and a removed one is put back', async () => {
    const headId = await createPayoutHead(db, owner, {
      ...{ name: 'Implant', picksDoctor: false },
    });
    const again = { name: 'IMPLANT', picksDoctor: false };
    await expect(createPayoutHead(db, owner, again)).rejects.toEqual(
      isRefused('This is already on the list.', 'name')
    );
    await expect(
      updatePayoutHead(db, owner, { headId: rental, ...again })
    ).rejects.toMatchObject({ field: 'name' });
    await updatePayoutHead(db, owner, { headId, name: 'implant', picksDoctor: true });
    await setPayoutHeadActive(db, owner, { headId, isActive: false });
    await expect(createPayoutHead(db, owner, again)).rejects.toEqual(
      isRefused('This was removed. Put it back instead.', 'name')
    );

    const namesOf = async (activeOnly: boolean) =>
      (await listPayoutHeads(db, front, { activeOnly })).map(({ name }) => name);
    expect(await namesOf(true)).not.toContain('implant');
    expect(await namesOf(false)).toContain('implant');
    await setPayoutHeadActive(db, owner, { headId, isActive: true });
    const heads = await listPayoutHeads(db, front, { activeOnly: true });
    expect(heads.at(-1)).toEqual({
      ...{ id: headId, name: 'implant', picksDoctor: true, isActive: true },
    });
  });

  test('knows a head that is not on it', async () => {
    const error = new NotFoundError('This head is not on the list.');
    const headId = 999_999;
    await expect(
      updatePayoutHead(db, owner, { headId, name: 'X', picksDoctor: false })
    ).rejects.toEqual(error);
    await expect(
      setPayoutHeadActive(db, owner, { headId, isActive: false })
    ).rejects.toEqual(error);
  });
});

describe('the audit log', () => {
  const lastSaid = async (count: number) => {
    const { entries } = await auditTrail(db, owner, { page: 1 });
    return entries
      .slice(0, count)
      .toReversed()
      .map((entry) => [entry.byName, auditSentence(entry)]);
  };

  test('says who entered, changed and removed a split, with amounts and no names', async () => {
    const { admission } = await getAdmission(db, front, admissionId);
    await save();
    await save([{ headId: surgeon, doctorId, amountPaise: 2_500_000 }], owner);
    await removePayoutSplit(db, owner, { admissionId });
    await save([{ headId: rental, amountPaise: 100_000 }]);
    const stay = `the payout split of admission ${admission.ipNo}`;
    expect(await lastSaid(4)).toEqual([
      [front.name, `Entered ${stay}: ₹28,000 in 3 rows`],
      [owner.name, `Changed ${stay} from ₹28,000 to ₹25,000`],
      [owner.name, `Removed ${stay} of ₹25,000`],
      [front.name, `Entered ${stay}: ₹1,000 in 1 row`],
    ]);

    const logged = await db
      .select({ action: auditLog.action, detail: auditLog.detail })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.entityId, admissionId),
          inArray(auditLog.action, ['payout_split.create', 'payout_split.update'])
        )
      )
      .orderBy(desc(auditLog.id));
    const three = [
      { headId: surgeon, doctorId, amountPaise: 2_000_000 },
      { headId: anaesthetist, doctorId: null, amountPaise: 500_000 },
      { headId: rental, doctorId: null, amountPaise: 300_000 },
    ];
    expect(logged.slice(1)).toEqual([
      {
        action: 'payout_split.update',
        detail: {
          ...{ amountPaise: 2_500_000, count: 1, fromPaise: 2_800_000, fromRows: three },
          rows: [{ headId: surgeon, doctorId, amountPaise: 2_500_000 }],
        },
      },
      {
        action: 'payout_split.create',
        detail: { amountPaise: 2_800_000, count: 3, rows: three },
      },
    ]);
  });

  test('says what was done to the list of heads', async () => {
    const headId = await createPayoutHead(db, owner, {
      ...{ name: 'Nurse', picksDoctor: false },
    });
    await updatePayoutHead(db, owner, {
      headId,
      name: 'Scrub nurse',
      picksDoctor: false,
    });
    await setPayoutHeadActive(db, owner, { headId, isActive: false });
    await setPayoutHeadActive(db, owner, { headId, isActive: true });
    expect((await lastSaid(4)).map(([, sentence]) => sentence)).toEqual([
      'Added Scrub nurse to the payout heads',
      'Changed the payout head Scrub nurse',
      'Took Scrub nurse off the payout heads',
      'Put Scrub nurse back on the payout heads',
    ]);
  });
});

test('the reports are the same before and after a split that names a doctor', async () => {
  await discharge();
  const today = istDate();
  const reports = async () => [
    await doctorWise(db, owner, { from: today, to: today }),
    await dayEnd(db, owner, { date: today }),
  ];
  const before = await reports();
  await save();
  expect(await reports()).toEqual(before);
});

test('the database refuses a row of zero and a second head of one name', async () => {
  const row = { admissionId, headId: rental, createdBy: front.id };
  await expect(
    db.insert(payoutSplitRows).values({ ...row, amountPaise: 0 })
  ).rejects.toMatchObject({ cause: { constraint: 'payout_split_rows_amount_check' } });
  await expect(db.insert(payoutHeads).values({ name: 'SURGEON' })).rejects.toMatchObject({
    cause: { constraint: 'payout_heads_name' },
  });
});
