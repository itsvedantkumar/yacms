import {
  type AnyColumn,
  and,
  gte,
  lt,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { payments } from '@/db/schema';
import { istDayRange } from '@/domain/dates';

/** The sum over a group, optionally of some rows only; zero when there are none. */
export const sumPaise = (amount: SQLWrapper, only: SQL = sql`true`) =>
  sql<number>`coalesce(sum(${amount}) filter (where ${only}), 0)`.mapWith(Number);

/** What a payment adds to the money held: a refund takes away. */
export const signedPaise = sql`(case ${payments.kind}
  when 'payment' then ${payments.amountPaise} else -${payments.amountPaise} end)`;

/** From the start of one day in India to the end of another. */
export const withinDays = (column: AnyColumn, from?: string, to?: string) =>
  and(
    from ? gte(column, istDayRange(from).start) : undefined,
    to ? lt(column, istDayRange(to).end) : undefined
  );

/** Adds up one amount of rows that are all on the page. */
export function total<Key extends string>(
  rows: readonly Record<Key, number>[],
  key: Key
): number {
  return rows.reduce((sum, row) => sum + row[key], 0);
}
