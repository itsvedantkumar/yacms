import { and, count, eq, gte, lte, or, sql } from 'drizzle-orm';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, bills, billType, payments } from '@/db/schema';
import { istDate, istDayRange } from '@/domain/dates';
import type { PaymentMode } from './bills';
import type { BillType } from './bills/insert';
import { signedPaise, sumPaise, withinDays } from './reports/sums';

/*
 * The numbers on the home screen that no list on it adds up to. Money is counted as in the
 * day-end report: payments minus refunds, on the day it changes hands.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Who is in a bed now, and how many came in today, also when they have left again. */
export async function admittedNow(
  db: Db,
  actor: Actor
): Promise<{ now: number; today: number }> {
  assertCan(actor, 'admission.list');
  const { start } = istDayRange(istDate());
  const isHere = eq(admissions.status, 'admitted');
  const isNew = gte(admissions.admittedAt, start);
  const [counts] = await db
    .select({
      now: count(sql`case when ${isHere} then 1 end`),
      today: count(sql`case when ${isNew} then 1 end`),
    })
    .from(admissions)
    .where(or(isHere, isNew));
  return counts!;
}

/** Everyone's payments for the owner, else those the user took. */
const ownPayments = (actor: Actor) =>
  can(actor, 'report.all') ? undefined : eq(payments.receivedBy, actor.id);

/** Today's money by payment mode: everyone's for the owner, else what the user took. */
export async function collectedToday(
  db: Db,
  actor: Actor
): Promise<{ mode: PaymentMode; paise: number }[]> {
  assertCan(actor, 'report.own');
  const today = istDate();
  return db
    .select({ mode: payments.mode, paise: sumPaise(signedPaise) })
    .from(payments)
    .where(and(withinDays(payments.createdAt, today, today), ownPayments(actor)))
    .groupBy(payments.mode)
    .orderBy(payments.mode);
}

/** The same money a week ago, from the start of that day to this time of it. */
export async function collectedByThisTimeLastWeek(db: Db, actor: Actor): Promise<number> {
  assertCan(actor, 'report.own');
  const weekAgo = new Date(Date.now() - 7 * DAY_MS);
  const [sum] = await db
    .select({ paise: sumPaise(signedPaise) })
    .from(payments)
    .where(
      and(
        withinDays(payments.createdAt, istDate(weekAgo)),
        lte(payments.createdAt, weekAgo),
        ownPayments(actor)
      )
    );
  return sum!.paise;
}

/** Everyone's money on each of the last days, today last. */
export async function collectionByDay(
  db: Db,
  actor: Actor,
  days: number
): Promise<{ date: string; paise: number }[]> {
  assertCan(actor, 'report.all');
  const now = Date.now();
  const dates = Array.from({ length: days }, (_, i) =>
    istDate(new Date(now - (days - 1 - i) * DAY_MS))
  );
  const sumOf = (date: string) =>
    sumPaise(signedPaise, withinDays(payments.createdAt, date, date));
  const [sums] = await db
    .select(Object.fromEntries(dates.map((date) => [date, sumOf(date)])))
    .from(payments)
    .where(withinDays(payments.createdAt, dates[0], dates.at(-1)));
  return dates.map((date) => ({ date, paise: sums![date]! }));
}

/** Everyone's money of today for each department; deposits belong to the IPD. */
export async function collectedByType(
  db: Db,
  actor: Actor
): Promise<{ type: BillType; paise: number }[]> {
  assertCan(actor, 'report.all');
  const today = istDate();
  const sumOf = (type: BillType) =>
    sumPaise(signedPaise, sql`coalesce(${bills.type}, 'ipd') = ${type}`);
  const [sums] = await db
    .select({
      opd: sumOf('opd'),
      ipd: sumOf('ipd'),
      pharmacy: sumOf('pharmacy'),
      lab: sumOf('lab'),
    })
    .from(payments)
    .leftJoin(bills, eq(bills.id, payments.billId))
    .where(withinDays(payments.createdAt, today, today));
  return billType.enumValues.map((type) => ({ type, paise: sums![type] }));
}
