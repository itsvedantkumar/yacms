// India has one time zone and no daylight saving, so a fixed offset is exact.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The calendar day in India, as `YYYY-MM-DD`. */
export function istDate(d: Date = new Date()): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** April to March: `2027-03-31` is `26-27`, `2027-04-01` is `27-28`. */
export function financialYear(isoDate: string): string {
  const { year, month } = parts(isoDate);
  const start = month >= 4 ? year : year - 1;
  return `${twoDigits(start)}-${twoDigits(start + 1)}`;
}

/** The instants at which a day in India starts and ends; `end` is excluded. */
export function istDayRange(isoDate: string): { start: Date; end: Date } {
  const start = new Date(`${isoDate}T00:00:00+05:30`);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Completed years (`34 y`), or completed months under one year (`7 m`). */
export function ageLabel(dob: string, on: string = istDate()): string {
  const born = parts(dob);
  const now = parts(on);
  const months =
    (now.year - born.year) * 12 + (now.month - born.month) - (now.day < born.day ? 1 : 0);
  return months >= 12 ? `${Math.floor(months / 12)} y` : `${months} m`;
}

function parts(isoDate: string) {
  return {
    year: Number(isoDate.slice(0, 4)),
    month: Number(isoDate.slice(5, 7)),
    day: Number(isoDate.slice(8, 10)),
  };
}

function twoDigits(year: number): string {
  return String(year % 100).padStart(2, '0');
}
