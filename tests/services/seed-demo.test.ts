import {
  eq,
  getTableColumns,
  getTableName,
  is,
  isNotNull,
  isNull,
  sql,
} from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { expect, test } from 'vitest';
import { loadActor } from '@/auth/session';
import type { Db } from '@/db/client';
import * as schema from '@/db/schema';
import { financialYear, istDate } from '@/domain/dates';
import { formatExpiry } from '@/domain/stock';
import { listOpd } from '@/services/appointments';
import { logAudit } from '@/services/audit';
import { createPatient } from '@/services/patients';
import { dues, patientVisits } from '@/services/patient-history';
import { deliveryPhotos, patientPrescriptions } from '@/services/photos';
import { expiringSoon, getDelivery, listMedicines, lowStock } from '@/services/stock';
import { getSummary, listSummaryWork } from '@/services/summaries';
import { copyRows } from '../../scripts/demo/copy';
import { seedDemo } from '../../scripts/demo/seed';
import { createTestDb } from '../helpers/db';
import { makeActor } from '../helpers/fixtures';

const passwords = {
  owner: 'demo-password-1',
  front_desk: 'demo-password-2',
  pharmacy: 'demo-password-3',
  lab: 'demo-password-4',
  doctor: 'demo-password-5',
};
const actor = { id: 1, role: 'owner', name: 'Test' } as const;
const TABLES = Object.values(schema).filter((value) => is(value, PgTable));

test('an assistant link is copied with its drafts and what was done through it', async () => {
  const [source, target] = [await createTestDb(), await createTestDb()];
  try {
    const { id: userId } = await makeActor(source.db, 'owner');
    const [link] = await source.db
      .insert(schema.assistantLinks)
      .values({ tokenHash: 'x', userId, label: 'Helper', createdBy: userId })
      .returning();
    await source.db.insert(schema.assistantDrafts).values({
      ...{ id: crypto.randomUUID(), linkId: link!.id, content: { changes: [] } },
      ...{ items: 1, patients: 0, lookAlikes: ['TST-000001'], expiresAt: new Date() },
    });
    await logAudit(source.db, { id: userId, assistantLinkId: link!.id }, 'test');
    await target.db.transaction((tx) => copyRows(source.db, tx));
    const rowsOf = async (db: Db) => [
      await db.select().from(schema.assistantLinks),
      await db.select().from(schema.assistantDrafts),
      await db.select().from(schema.auditLog),
    ];
    const copied = await rowsOf(target.db);
    expect(copied.map(({ length }) => length)).toEqual([1, 1, 1]);
    expect(copied).toEqual(await rowsOf(source.db));
  } finally {
    await source.close();
    await target.close();
  }
});

test.each([
  ['now', new Date()],
  ['just after midnight, in a new financial year', new Date('2026-04-03T18:40:00Z')],
  ['on a Sunday morning', new Date('2026-08-02T04:00:00Z')],
])('the demo is alive and adds up, seeded %s', { timeout: 60_000 }, async (_, now) => {
  const { db, close } = await createTestDb();
  try {
    // Someone tried the login page before the demo was there.
    const early = { action: 'login.failed', detail: {}, at: new Date('2026-01-01') };
    await db.insert(schema.auditLog).values(early);
    const made = await seedDemo(db, passwords, now);
    expect(made!.patients).toBeGreaterThan(25);
    expect(await db.$count(schema.bills)).toBe(made!.bills);

    // Nothing is dated after the seed, except bookings. The settings were there before it.
    for (const table of TABLES) {
      if (table === schema.clinicSettings) continue;
      for (const column of Object.values(getTableColumns(table))) {
        if (column.getSQLType() !== 'timestamp with time zone') continue;
        const late = await db.$count(table, sql`${column} > ${now.toISOString()}`);
        expect([getTableName(table), column.name, late]).toEqual([
          getTableName(table),
          column.name,
          0,
        ]);
      }
    }

    // Numbers rise with time, from 1 and on into the next financial year.
    const bills = await db.select().from(schema.bills).orderBy(schema.bills.id);
    const payments = await db.select().from(schema.payments).orderBy(schema.payments.id);
    const numbers = new Map<string, number>();
    const inOrder = [
      ...bills.map((bill) => ({ no: bill.billNo, at: bill.createdAt })),
      ...payments.map((payment) => ({ no: payment.receiptNo, at: payment.createdAt })),
    ];
    for (const { no, at } of inOrder) {
      const [series, fy, digits] = no.split('/');
      expect(fy).toBe(financialYear(istDate(at)));
      const last = numbers.get(series!) ?? 0;
      expect(Number(digits)).toBe(last + 1);
      numbers.set(series!, last + 1);
    }
    expect(bills.map(({ createdAt }) => createdAt)).toEqual(
      bills.map(({ createdAt }) => createdAt).sort((a, b) => a.getTime() - b.getTime())
    );

    // The money on bills is the money in payments, and stock is the sum of its moves.
    for (const bill of bills) {
      const paid = payments
        .filter(({ billId }) => billId === bill.id)
        .reduce((sum, p) => sum + (p.kind === 'refund' ? -1 : 1) * p.amountPaise, 0);
      expect([bill.billNo, bill.paidPaise]).toEqual([bill.billNo, paid]);
    }
    const moved = await db
      .select({
        onHand: schema.medicineBatches.qtyOnHand,
        moves: sql`sum(${schema.stockMovements.qtyDelta})`.mapWith(Number),
      })
      .from(schema.medicineBatches)
      .innerJoin(
        schema.stockMovements,
        sql`${schema.stockMovements.batchId} = ${schema.medicineBatches.id}`
      )
      .groupBy(schema.medicineBatches.id);
    for (const { onHand, moves } of moved) expect(onHand).toBe(moves);
    const { mfgDate } = schema.medicineBatches;
    expect(await db.$count(schema.medicineBatches, isNull(mfgDate))).toBe(0);
    const listed = await listMedicines(db, actor);
    expect(listed.filter(({ batches }) => batches.length > 1).length).toBeGreaterThan(2);

    // What the two photos show is what was entered.
    const [bill] = await db
      .select({ deliveryId: schema.photos.deliveryId })
      .from(schema.photos)
      .where(eq(schema.photos.kind, 'supplier_bill'));
    const delivery = await getDelivery(db, actor, bill!.deliveryId!);
    expect(await deliveryPhotos(db, actor, delivery.id)).toHaveLength(1);
    expect(delivery.supplier).toBe('Example Distributors');
    expect(
      delivery.lines.map((line) => [
        ...[line.medicineName, line.batchNo, formatExpiry(line.expiry)],
        ...[line.packSize, line.units / line.packSize, line.packMrpPaise / 100],
      ])
    ).toEqual([
      ['Ibuprofen 400', 'IBX2607', '06/2030', 15, 30, 28],
      ['Cetirizine 10', 'CTZ1184', '09/2030', 10, 40, 18],
      ['Pantoprazole 40', 'PNT0935', '12/2030', 15, 40, 140],
    ]);
    const [asha] = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.name, 'Asha Example'));
    const [prescription] = await patientPrescriptions(db, actor, asha!.id);
    const visitsOfAsha = await patientVisits(db, actor, {
      ...{ patientId: asha!.id, limit: 100 },
    });
    const { writtenOn } = prescription!;
    expect(
      visitsOfAsha.filter(({ date }) => date === writtenOn).map((v) => v.doctorName)
    ).toEqual(['Dr Demo One']);

    // Every screen has something to show.
    const visits = (await listOpd(db, actor, { date: istDate(now) })).flatMap((doctor) =>
      doctor.sittings.flatMap((sitting) => sitting.visits)
    );
    const isBooked = visits.filter(({ status }) => status === 'booked');
    expect(isBooked.length).toBeLessThan(visits.length);
    expect(isBooked.some(({ bill }) => bill === null)).toBe(true);
    expect(isBooked.some(({ bill }) => bill?.balancePaise === 0)).toBe(true);
    expect(
      isBooked.some(({ bill }) => bill && bill.paidPaise > 0 && bill.balancePaise > 0)
    ).toBe(true);
    expect((await dues(db, actor)).length).toBeGreaterThan(3);
    expect(new Set(bills.map(({ labStatus }) => labStatus))).toEqual(
      new Set([null, 'sample_pending', 'sample_taken', 'report_ready'])
    );
    const stays = await db.select().from(schema.admissions);
    expect(stays.map(({ status }) => status).sort()).toEqual([
      ...['admitted', 'admitted', 'discharged'],
    ]);
    // The doctor who can sign in has one summary to sign, and one that was signed when the
    // patient went home.
    const [login] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.role, 'doctor'));
    const doctor = (await loadActor(db, login!.id))!;
    const { toSign, admitted } = await listSummaryWork(db, doctor);
    expect(toSign).toHaveLength(1);
    expect(admitted).toEqual(toSign);
    const draft = await getSummary(db, doctor, toSign[0]!.admissionId);
    expect(draft).toMatchObject({
      signature: null,
      signer: { name: 'Dr Demo One' },
      content: { dischargeDate: istDate(now) },
    });
    const { id, dischargedAt } = stays.find(({ status }) => status === 'discharged')!;
    const { signature, content } = await getSummary(db, doctor, id);
    expect(signature).toMatchObject({ name: 'Dr Demo One', registrationNo: 'DEMO 1' });
    expect(istDate(signature!.at)).toBe(istDate(dischargedAt!));
    expect(content.dischargeDate).toBe(istDate(dischargedAt!));
    expect(bills.some(({ status }) => status === 'cancelled')).toBe(true);
    if (istDate(now) === istDate()) {
      expect((await lowStock(db, actor)).map(({ name }) => name)).toContain(
        'Salbutamol inhaler'
      );
      expect((await expiringSoon(db, actor)).map((batch) => batch.medicineName)).toEqual([
        'Cough syrup 100 ml',
      ]);
      expect((await listSummaryWork(db, doctor)).signed).toMatchObject([
        { admissionId: id },
      ]);
    }

    // The next patient carries on where the seed stopped, and a second run does nothing.
    const { uhid } = await createPatient(db, actor, {
      name: 'Next',
      sex: 'female',
      birth: { years: 30 },
    });
    expect(uhid).toBe(`TST-${String(made!.patients + 1).padStart(6, '0')}`);
    expect(await seedDemo(db, passwords, now)).toBeNull();
  } finally {
    await close();
  }
});

test('the copy has every row and every column', { timeout: 60_000 }, async () => {
  const [source, target] = await Promise.all([createTestDb(), createTestDb()]);
  try {
    const { db } = source;
    await seedDemo(db, passwords);
    // The seed leaves these two to the visitors.
    await db.update(schema.patients).set({ welcomedAt: new Date() });
    await db.update(schema.appointments).set({ reviewAskedAt: new Date() });
    // A new database has the first heads already, here with one that is not in the source.
    await db
      .update(schema.payoutHeads)
      .set({ isActive: false })
      .where(eq(schema.payoutHeads.name, 'Anaesthetist'));
    await target.db.insert(schema.payoutHeads).values({ name: 'Left over' });
    await target.db.transaction((tx) => copyRows(db, tx));

    for (const table of TABLES) {
      // The settings are copied by `seedDemo`, and the log gets new ids.
      if (table === schema.clinicSettings) continue;
      const rowsOf = async (from: Db) =>
        (await from.select().from(table))
          .map((row) =>
            JSON.stringify(table === schema.auditLog ? { ...row, id: 0 } : row)
          )
          .sort();
      expect(await rowsOf(target.db), getTableName(table)).toEqual(await rowsOf(db));
    }
    for (const column of [
      schema.users.doctorId,
      schema.medicineBatches.mfgDate,
      schema.patients.welcomedAt,
      schema.appointments.reviewAskedAt,
      schema.dischargeSummaries.signedAt,
      schema.dischargeSummaries.patientDob,
      schema.dischargeSummaries.seller,
    ]) {
      const filled = await target.db.$count(column.table, isNotNull(column));
      expect(filled, column.name).toBeGreaterThan(0);
    }
    const { reviewUrl } = schema.clinicSettings;
    expect(await db.select({ reviewUrl }).from(schema.clinicSettings)).toEqual([
      { reviewUrl: 'https://example.com/review' },
    ]);
  } finally {
    await Promise.all([source.close(), target.close()]);
  }
});
