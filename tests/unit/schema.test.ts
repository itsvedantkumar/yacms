import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Db } from '@/db/client';
import {
  admissions,
  appointments,
  bills,
  clinicSettings,
  dischargeSummaries,
  doctors,
  doctorSittings,
  medicineBatches,
  medicines,
  numberSeries,
  patients,
  payments,
  users,
} from '@/db/schema';
import { logAudit } from '@/services/audit';
import { createTestDb, type TestDb } from '../helpers/db';

let testDb: TestDb;
let db: Db;
let userId: number;
let doctorId: number;
let sittingId: number;
let patientId: number;
let otherPatientId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  const [user] = await db
    .insert(users)
    .values({
      username: 'front1',
      fullName: 'Front One',
      role: 'front_desk',
      passwordHash: 'x',
    })
    .returning();
  userId = user!.id;
  const [doctor] = await db
    .insert(doctors)
    .values({
      name: 'Dr Test',
      speciality: 'General Medicine',
      newFeePaise: 50000,
      sortOrder: 1,
    })
    .returning();
  doctorId = doctor!.id;
  const [sitting] = await db
    .insert(doctorSittings)
    .values({
      doctorId,
      weekday: 1,
      startTime: '10:00',
      endTime: '12:00',
      maxPatients: 3,
    })
    .returning();
  sittingId = sitting!.id;
  const person = {
    sex: 'female',
    dob: '1992-01-01',
    dobEstimated: true,
    createdBy: userId,
  } as const;
  const rows = await db
    .insert(patients)
    .values([
      { ...person, uhid: 'TST-000001', name: 'Asha' },
      { ...person, uhid: 'TST-000002', name: 'Bina' },
    ])
    .returning();
  patientId = rows[0]!.id;
  otherPatientId = rows[1]!.id;
});
afterAll(() => testDb.close());

/** The write must be refused by exactly this constraint, not by some other mistake. */
async function expectRefusedBy(constraint: string, write: PromiseLike<unknown>) {
  const error = await Promise.resolve(write).then(
    () => undefined,
    (e: Error) => e
  );
  expect(error?.cause).toMatchObject({ constraint });
}

test('patient numbers start at 1', async () => {
  const [row] = await db
    .select({ n: sql<string>`nextval('patient_uhid_seq')`.mapWith(Number) })
    .from(sql`(select 1) as one`);
  expect(row!.n).toBe(1);
});

test('one booked place per patient, sitting and date; a cancelled one does not count', async () => {
  const booking = {
    patientId,
    doctorId,
    sittingId,
    date: '2026-12-28',
    visitType: 'new',
    status: 'booked',
    createdBy: userId,
  } as const;
  await db.insert(appointments).values({ ...booking, tokenNo: 1, status: 'cancelled' });
  await db.insert(appointments).values({ ...booking, tokenNo: 2 });
  await expectRefusedBy(
    'appointments_one_booking_per_patient',
    db.insert(appointments).values({ ...booking, tokenNo: 3 })
  );
  await expectRefusedBy(
    'appointments_token_unique',
    db.insert(appointments).values({ ...booking, patientId: otherPatientId, tokenNo: 2 })
  );
  await db.insert(appointments).values({ ...booking, date: '2027-01-04', tokenNo: 1 });
});

test('one open admission per patient; a discharged one does not count', async () => {
  const admission = {
    patientId,
    doctorId,
    status: 'admitted',
    admittedAt: new Date(),
    createdBy: userId,
  } as const;
  await db
    .insert(admissions)
    .values({ ...admission, ipNo: 'ADM/26-27/000001', status: 'discharged' });
  await db.insert(admissions).values({ ...admission, ipNo: 'ADM/26-27/000002' });
  await expectRefusedBy(
    'admissions_one_open_per_patient',
    db.insert(admissions).values({ ...admission, ipNo: 'ADM/26-27/000003' })
  );
});

test('stock cannot go below zero', async () => {
  const [medicine] = await db
    .insert(medicines)
    .values({ name: 'Paracetamol' })
    .returning();
  expect(medicine).toMatchObject({ hsn: '3004', gstRateBp: 500, unit: 'tablet' });
  await db.insert(medicineBatches).values({
    medicineId: medicine!.id,
    batchNo: 'B1',
    expiry: '2027-12-31',
    packSize: 10,
    packMrpPaise: 3500,
    qtyOnHand: 5,
    receivedOn: '2026-12-23',
    createdBy: userId,
  });
  await expectRefusedBy(
    'medicine_batches_qty_on_hand_check',
    db.update(medicineBatches).set({ qtyOnHand: sql`${medicineBatches.qtyOnHand} - 6` })
  );
});

test('a batch is not made after it expires', async () => {
  const [medicine] = await db.insert(medicines).values({ name: 'Dated' }).returning();
  const batch = {
    ...{ medicineId: medicine!.id, expiry: '2027-01-31', packSize: 10 },
    ...{ packMrpPaise: 3500, qtyOnHand: 5, receivedOn: '2026-12-23', createdBy: userId },
  };
  await expectRefusedBy(
    'medicine_batches_mfg_date_check',
    db.insert(medicineBatches).values({ ...batch, batchNo: 'M1', mfgDate: '2027-02-01' })
  );
  await db.insert(medicineBatches).values([
    { ...batch, batchNo: 'M2', mfgDate: '2027-01-01' },
    { ...batch, batchNo: 'M3' },
  ]);
});

test('a discharge summary is signed whole or not at all, one row per version', async () => {
  const [stay] = await db
    .insert(admissions)
    .values({
      ...{ patientId: otherPatientId, doctorId, status: 'admitted', createdBy: userId },
      ipNo: 'ADM/26-27/000009',
    })
    .returning();
  const summary = {
    ...{ admissionId: stay!.id, version: 1, createdBy: userId, updatedBy: userId },
    ...{ vitals: {}, diagnosis: '', treatment: '', medicines: [], followUp: '' },
  };
  const signature = {
    ...{ signedAt: new Date(), signedBy: userId, signerName: 'Dr Test' },
  };
  for (const missing of ['signedAt', 'signedBy', 'signerName']) {
    await expectRefusedBy(
      'discharge_summaries_signed_check',
      db.insert(dischargeSummaries).values({ ...summary, ...signature, [missing]: null })
    );
    await expectRefusedBy(
      'discharge_summaries_signed_check',
      db.insert(dischargeSummaries).values({
        ...summary,
        [missing]: signature[missing as keyof typeof signature],
      })
    );
  }
  await expectRefusedBy(
    'discharge_summaries_version_check',
    db.insert(dischargeSummaries).values({ ...summary, version: 0 })
  );
  await db.insert(dischargeSummaries).values({ ...summary, ...signature });
  await db.insert(dischargeSummaries).values({ ...summary, version: 2 });
  await expectRefusedBy(
    'discharge_summaries_admission_version_unique',
    db.insert(dischargeSummaries).values({ ...summary, version: 2 })
  );
  const unknown = { ...summary, version: 3, dischargeType: 'absconded' as never };
  await expect(db.insert(dischargeSummaries).values(unknown)).rejects.toMatchObject({
    cause: { message: expect.stringContaining('enum discharge_type') },
  });
});

test('a new database has the one clinic settings row, and refuses a second', async () => {
  const [row, ...others] = await db.select().from(clinicSettings);
  expect(others).toEqual([]);
  expect(row).toMatchObject({
    id: 1,
    clinicName: 'Test Clinic',
    clinicGstin: null,
    uhidPrefix: 'TST',
    ipdMedicinesExempt: true,
    staffBilling: true,
    reviewUrl: null,
  });
  await expectRefusedBy(
    'clinic_settings_single_row',
    db.insert(clinicSettings).values({ ...row!, id: 2 })
  );
});

test('a sitting must end after it starts', async () => {
  await expectRefusedBy(
    'doctor_sittings_time_check',
    db.insert(doctorSittings).values({
      doctorId,
      weekday: 1,
      startTime: '12:00',
      endTime: '12:00',
      maxPatients: 3,
    })
  );
});

describe('bills and payments', () => {
  const bill = () => ({
    billNo: 'OPD/26-27/000001',
    requestId: crypto.randomUUID(),
    type: 'opd' as const,
    status: 'issued' as const,
    docTitle: 'Bill cum Receipt',
    taxed: false,
    patientId,
    subtotalPaise: 50045,
    discountPaise: 0,
    taxablePaise: 50045,
    taxPaise: 0,
    roundOffPaise: -45,
    totalPaise: 50000,
    createdBy: userId,
  });

  test('money comes back as numbers, round off may be negative, a total may not', async () => {
    const [saved] = await db.insert(bills).values(bill()).returning();
    expect(saved).toMatchObject({ totalPaise: 50000, roundOffPaise: -45, paidPaise: 0 });
    await expectRefusedBy(
      'bills_total_paise_check',
      db.insert(bills).values({ ...bill(), billNo: 'OPD/26-27/000002', totalPaise: -1 })
    );
  });

  test('a payment belongs to a bill or an admission', async () => {
    await expectRefusedBy(
      'payments_target_check',
      db.insert(payments).values({
        receiptNo: 'RCP/26-27/000001',
        requestId: crypto.randomUUID(),
        kind: 'payment',
        mode: 'cash',
        amountPaise: 100,
        patientId,
        receivedBy: userId,
      })
    );
  });
});

test('number_series supports the gapless upsert', async () => {
  const next = async () => {
    const [row] = await db
      .insert(numberSeries)
      .values({ series: 'OPD', fy: '26-27', lastNo: 1 })
      .onConflictDoUpdate({
        target: [numberSeries.series, numberSeries.fy],
        set: { lastNo: sql`${numberSeries.lastNo} + 1` },
      })
      .returning();
    return row!.lastNo;
  };
  expect([await next(), await next()]).toEqual([1, 2]);
});

test('an audit entry is dropped with the transaction it belongs to', async () => {
  await logAudit(db, { id: userId }, 'bill.cancel', 'bill', 7, { amountPaise: 100 });
  await logAudit(db, null, 'login.failed');
  await db
    .transaction(async (tx) => {
      await logAudit(tx, null, 'rolled.back');
      throw new Error('stop');
    })
    .catch(() => {});
  const rows = await db.query.auditLog.findMany();
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    userId,
    action: 'bill.cancel',
    entity: 'bill',
    entityId: 7,
    detail: { amountPaise: 100 },
  });
  expect(rows[1]).toMatchObject({ userId: null, entity: null, detail: {} });
});
