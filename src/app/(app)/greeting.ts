import { istDate } from '@/domain/dates';

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** "Good morning, Meera", by the time in India. A doctor keeps the whole name. */
export function greeting(name: string, now: Date = new Date()): string {
  const hour = Number(clock.format(now));
  const time = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return `Good ${time}, ${/^dr\b/i.test(name) ? name : name.split(' ')[0]}`;
}

const inUtc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...options });
const weekday = inUtc({ weekday: 'long' });
const dayAndMonth = inUtc({ day: 'numeric', month: 'long' });

/** "Wednesday, 30 December." */
export function todayLine(now: Date = new Date()): string {
  const day = new Date(istDate(now));
  return `${weekday.format(day)}, ${dayAndMonth.format(day)}.`;
}

const WORDS = 'No One Two Three Four Five Six Seven Eight Nine'.split(' ');

/** A number at the start of a sentence: "Four", and from ten on "12". */
export const countWord = (count: number): string => WORDS[count] ?? String(count);

/** "Four doctors are sitting today." */
export function sittingLine(count: number): string {
  if (count === 0) return 'No doctor sits today.';
  if (count === 1) return 'One doctor is sitting today.';
  return `${countWord(count)} doctors are sitting today.`;
}
