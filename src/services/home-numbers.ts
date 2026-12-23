import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, appointments, bills, payments } from '@/db/schema';
import { istDate } from '@/domain/dates';
import type { PaymentMode } from './bills';
import { signedPaise, sumPaise, withinDays } from './reports/sums';

/*
 * The numbers on the home screen. Each says what the list behind it adds up to, without
 * loading that list: home is the screen that opens most.
 */

/** Today's booked visits, and those of them without a bill. */
export async function visitsToday(
  db: Db,
  actor: Actor
): Promise<{ booked: number; notCollected: number }> {
  assertCan(actor, 'appointment.manage');
  const [row] = await db
    .select({
      booked: sql`count(*)`.mapWith(Number),
      notCollected: sql`count(*) filter (where ${isNull(appointments.billId)})`.mapWith(
        Number
      ),
    })
    .from(appointments)
    .where(and(eq(appointments.date, istDate()), eq(appointments.status, 'booked')));
  return row!;
}

export async function admittedNow(db: Db, actor: Actor): Promise<number> {
  assertCan(actor, 'admission.list');
  return db.$count(admissions, eq(admissions.status, 'admitted'));
}

/** Payments minus refunds today, as in the day-end report: everyone's for the owner. */
export async function collectedToday(
  db: Db,
  actor: Actor
): Promise<{ mode: PaymentMode; paise: number }[]> {
  assertCan(actor, 'report.own');
  const today = istDate();
  return db
    .select({ mode: payments.mode, paise: sumPaise(signedPaise) })
    .from(payments)
    .where(
      and(
        withinDays(payments.createdAt, today, today),
        can(actor, 'report.all') ? undefined : eq(payments.receivedBy, actor.id)
      )
    )
    .groupBy(payments.mode)
    .orderBy(payments.mode);
}

/** What all patients together still owe on their bills. */
export async function pendingPaise(db: Db, actor: Actor): Promise<number> {
  assertCan(actor, 'dues.read');
  const [row] = await db
    .select({ paise: sumPaise(sql`${bills.totalPaise} - ${bills.paidPaise}`) })
    .from(bills)
    .where(
      and(
        eq(bills.status, 'issued'),
        eq(bills.onIpdAccount, false),
        gt(bills.totalPaise, bills.paidPaise)
      )
    );
  return row!.paise;
}
