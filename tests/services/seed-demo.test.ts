import { and, eq, getTableColumns, getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { expect, test } from 'vitest';
import * as schema from '@/db/schema';
import { financialYear, istDate } from '@/domain/dates';
import { listOpd } from '@/services/appointments';
import { createPatient } from '@/services/patients';
import { dues } from '@/services/patient-history';
import { expiringSoon, lowStock } from '@/services/stock';
import { seedDemo } from '../../scripts/demo/seed';
import { createTestDb } from '../helpers/db';

const passwords = {
  owner: 'demo-password-1',
  front_desk: 'demo-password-2',
  pharmacy: 'demo-password-3',
  lab: 'demo-password-4',
  doctor: 'demo-password-5',
};
const actor = { id: 1, role: 'owner', name: 'Test' } as const;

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
    for (const table of Object.values(schema).filter((value) => is(value, PgTable))) {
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

    // Numbers rise with time, from 1 in each financial year.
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
      const last = numbers.get(`${series} ${fy}`) ?? 0;
      expect(Number(digits)).toBe(last + 1);
      numbers.set(`${series} ${fy}`, last + 1);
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
    expect(stays.map(({ status }) => status).sort()).toEqual(['admitted', 'discharged']);
    // The doctor who can sign in has the discharged patient.
    const [signer] = await db
      .select({ fullName: schema.users.fullName, doctor: schema.doctors.name })
      .from(schema.users)
      .innerJoin(schema.admissions, eq(schema.admissions.doctorId, schema.users.doctorId))
      .innerJoin(schema.doctors, eq(schema.doctors.id, schema.users.doctorId))
      .where(
        and(eq(schema.users.role, 'doctor'), eq(schema.admissions.status, 'discharged'))
      );
    expect(signer).toEqual({ fullName: 'Dr Demo One', doctor: 'Dr Demo One' });
    expect(bills.some(({ status }) => status === 'cancelled')).toBe(true);
    if (istDate(now) === istDate()) {
      expect((await lowStock(db, actor)).map(({ name }) => name)).toContain(
        'Salbutamol inhaler'
      );
      expect((await expiringSoon(db, actor)).map((batch) => batch.medicineName)).toEqual([
        'Cough syrup 100 ml',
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
