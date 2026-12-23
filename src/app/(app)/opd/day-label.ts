const WEEKDAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' '
  );
const NEAR_DAYS = ['Today', 'Tomorrow'];
const DAY_MS = 24 * 60 * 60 * 1000;

/** `2026-12-23` as `Wednesday 23 December`, with "Today" or "Tomorrow" before it. */
export function dayLabel(isoDate: string, today: string): string {
  const date = new Date(isoDate);
  const text = `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  const near = NEAR_DAYS[daysBetween(today, isoDate)];
  return near ? `${near}, ${text}` : text;
}

/** For the middle of a sentence: `today`, `tomorrow` or the weekday and date. */
export function shortDay(isoDate: string, today: string): string {
  return (
    NEAR_DAYS[daysBetween(today, isoDate)]?.toLowerCase() ?? dayLabel(isoDate, today)
  );
}

function daysBetween(from: string, to: string): number {
  return (new Date(to).getTime() - new Date(from).getTime()) / DAY_MS;
}
