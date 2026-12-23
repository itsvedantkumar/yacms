import { dayParam } from '@/components/date-filter';
import { formatDay } from '@/components/format';
import { istDate } from '@/domain/dates';

type Param = string | string[] | undefined;

export const daysAgo = (days: number) =>
  istDate(new Date(Date.now() - days * 24 * 60 * 60 * 1000));

/** The first and last day of this month so far, or of the whole month before. */
export function monthDays(which: 'this' | 'last'): { from: string; to: string } {
  const today = istDate();
  const firstOfMonth = `${today.slice(0, 8)}01`;
  if (which === 'this') return { from: firstOfMonth, to: today };
  const last = new Date(`${firstOfMonth}T00:00:00Z`);
  last.setUTCDate(0);
  const to = last.toISOString().slice(0, 10);
  return { from: `${to.slice(0, 8)}01`, to };
}

/** `1 Dec 2026 to 23 Dec 2026`, or the one day. */
export function formatDays({ from, to }: { from: string; to: string }): string {
  return from === to ? formatDay(from) : `${formatDay(from)} to ${formatDay(to)}`;
}

/** `?from=&to=`, this month when missing, and the right way round. */
export function daysParam(params: { from?: Param; to?: Param }) {
  const month = monthDays('this');
  const from = dayParam(params.from, month.from);
  const to = dayParam(params.to, month.to);
  return from <= to ? { from, to } : { from: to, to: from };
}
