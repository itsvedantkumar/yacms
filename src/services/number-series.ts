import { sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { numberSeries } from '@/db/schema';
import { financialYear, istDate } from '@/domain/dates';

/** Bills by type, `RCP` for payments and refunds, `ADM` for admissions. */
export type Series = 'OPD' | 'IPD' | 'PH' | 'LAB' | 'RCP' | 'ADM';

/**
 * The next number, such as `OPD/26-27/000123`, for a record made at `at`. A new financial
 * year changes the year in it, and the count goes on.
 *
 * Call it inside the transaction that saves the record, as late as possible: a
 * rollback gives the number back, and until the commit everyone else who needs
 * this series waits. When one transaction takes several, `RCP` comes last.
 */
export async function nextNumber(tx: Db, series: Series, at: Date): Promise<string> {
  const fy = financialYear(istDate(at));
  // Two first numbers of a year at once: the second waits for the row of the first and
  // then takes the update.
  const lastOfAnyYear = sql`(select max(${numberSeries.lastNo}) from ${numberSeries} where ${numberSeries.series} = ${series})`;
  const [row] = await tx
    .insert(numberSeries)
    .values({ series, fy, lastNo: sql`coalesce(${lastOfAnyYear}, 0) + 1` })
    .onConflictDoUpdate({
      target: [numberSeries.series, numberSeries.fy],
      set: { lastNo: sql`${numberSeries.lastNo} + 1` },
    })
    .returning({ lastNo: numberSeries.lastNo });
  return `${series}/${fy}/${String(row!.lastNo).padStart(6, '0')}`;
}
