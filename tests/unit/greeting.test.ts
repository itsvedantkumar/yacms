import { expect, test } from 'vitest';
import {
  comparedLine,
  greeting,
  sittingLine,
  todayLine,
  withDoctors,
} from '@/app/(app)/greeting';
import { initials } from '@/components/avatar';
import { axisTop } from '@/components/bar-chart';

test.each([
  // Midnight, noon and five in India, a minute before and on the hour.
  ['2026-12-29T18:30:00Z', 'Good morning, Meera'],
  ['2026-12-30T06:29:00Z', 'Good morning, Meera'],
  ['2026-12-30T06:30:00Z', 'Good afternoon, Meera'],
  ['2026-12-30T11:29:00Z', 'Good afternoon, Meera'],
  ['2026-12-30T11:30:00Z', 'Good evening, Meera'],
])('at %s the greeting is "%s"', (now, words) => {
  expect(greeting('Meera Example', new Date(now))).toBe(words);
});

test('a doctor is greeted by the whole name, and the day is that of India', () => {
  const now = new Date('2026-12-29T19:00:00Z');
  expect(greeting('Dr Anjali Rao', now)).toBe('Good morning, Dr Anjali Rao');
  expect(todayLine(now)).toBe('Wednesday, 30 December.');
});

test('the number of doctors is a word up to nine', () => {
  expect(sittingLine(0)).toBe('No doctor sits today.');
  expect(sittingLine(1)).toBe('One doctor is sitting today.');
  expect(sittingLine(4)).toBe('Four doctors are sitting today.');
  expect(sittingLine(12)).toBe('12 doctors are sitting today.');
  expect([0, 1, 4, 12].map(withDoctors)).toEqual([
    'No doctor sits today',
    'With one doctor',
    'With four doctors',
    'With 12 doctors',
  ]);
});

test.each([
  [108_00, 100_00, '8% more than last Wednesday, same time'],
  [92_00, 100_00, '8% less than last Wednesday, same time'],
  [0, 100_00, '100% less than last Wednesday, same time'],
  [100_40, 100_00, 'Same as last Wednesday, same time'],
  [99_60, 100_00, 'Same as last Wednesday, same time'],
  [500_00, 0, 'Nothing by this time last Wednesday'],
  [500_00, -20_00, 'Nothing by this time last Wednesday'],
])('%i paise against %i a week ago: "%s"', (today, lastWeek, words) => {
  // Already Wednesday in India, still Tuesday in London.
  expect(comparedLine(today, lastWeek, new Date('2026-12-29T19:00:00Z'))).toBe(words);
});

test('initials leave out the title', () => {
  expect(initials('Dr Anjali Deshmukh')).toBe('AD');
  expect(initials('Lakshmi Venkata Rao')).toBe('LV');
  expect(initials('Asha')).toBe('A');
});

test('the top line of the chart is a round number that no bar passes', () => {
  expect([0, 1, 990, 1001, 24_000, 44_000, 100_000].map(axisTop)).toEqual([
    1, 1, 1000, 2000, 25_000, 50_000, 100_000,
  ]);
});
