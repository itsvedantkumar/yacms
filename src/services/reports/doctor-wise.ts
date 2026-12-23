import { and, asc, eq, sql } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { billItems, bills, doctors } from '@/db/schema';
import { sumPaise, total, withinDays } from './sums';

type Shares = {
  /** Lines on bills, such as consultations. */
  count: number;
  amountPaise: number;
  doctorPaise: number;
  clinicPaise: number;
};
export type DoctorWise = {
  doctors: (Shares & { doctorId: number; name: string })[];
  totals: Shares;
};

/**
 * What was billed under each doctor's name, after discount, and how it is shared. The
 * share is the one stored on the line when the bill was made. Cancelled bills are out.
 */
export async function doctorWise(
  db: Db,
  actor: Actor,
  { from, to }: { from: string; to: string }
): Promise<DoctorWise> {
  assertCan(actor, 'report.all');
  const sharePaise = sql`round(${billItems.amountPaise} * coalesce(${billItems.shareBp}, 0) / 10000.0)`;
  const rows = await db
    .select({
      doctorId: doctors.id,
      name: doctors.name,
      count: sql<number>`count(*)`.mapWith(Number),
      amountPaise: sumPaise(billItems.amountPaise),
      doctorPaise: sumPaise(sharePaise),
    })
    .from(billItems)
    .innerJoin(bills, eq(bills.id, billItems.billId))
    .innerJoin(doctors, eq(doctors.id, billItems.doctorId))
    .where(and(eq(bills.status, 'issued'), withinDays(bills.createdAt, from, to)))
    .groupBy(doctors.id)
    .orderBy(asc(doctors.sortOrder), asc(doctors.id));
  const shares = rows.map((row) => ({
    ...row,
    clinicPaise: row.amountPaise - row.doctorPaise,
  }));
  return {
    doctors: shares,
    totals: {
      count: total(shares, 'count'),
      amountPaise: total(shares, 'amountPaise'),
      doctorPaise: total(shares, 'doctorPaise'),
      clinicPaise: total(shares, 'clinicPaise'),
    },
  };
}
