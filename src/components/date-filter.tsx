import Form from 'next/form';
import type { ReactNode } from 'react';
import { istDate } from '@/domain/dates';
import { DayFields } from './day-fields';

type Props = {
  /** The page itself, such as `/reports/doctors`. */
  action: string;
  /** After the "Show" button. Named fields in it go into the address too. */
  children?: ReactNode;
} & ({ date: string } | { from: string; to: string });

/**
 * Chooses the day (`?date=`) or the days (`?from=&to=`) that a page shows. The page
 * reads them back with `dayParam`.
 */
export function DateFilter({ action, children, ...days }: Props) {
  const fields =
    'date' in days
      ? [{ name: 'date', label: 'Date', value: days.date }]
      : [
          { name: 'from', label: 'From', value: days.from },
          { name: 'to', label: 'To', value: days.to },
        ];
  return (
    <Form
      action={action}
      className="grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap print:hidden"
    >
      <DayFields fields={fields}>{children}</DayFields>
    </Form>
  );
}

/** A `YYYY-MM-DD` day from the address, or `fallback` (today) when it is not a day. */
export function dayParam(
  value: string | string[] | undefined,
  fallback: string = istDate()
): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const date = new Date(`${value}T00:00:00Z`);
  const isRealDay = !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  return isRealDay ? value : fallback;
}
