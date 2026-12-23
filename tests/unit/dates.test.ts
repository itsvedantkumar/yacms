import { describe, expect, test } from 'vitest';
import { ageLabel, financialYear, istDate, istDayRange } from '@/domain/dates';

test('istDate is already the next day while UTC is still on the previous one', () => {
  expect(istDate(new Date('2026-12-23T18:29:59.999Z'))).toBe('2026-12-23');
  expect(istDate(new Date('2026-12-23T18:30:00.000Z'))).toBe('2026-12-24');
});

describe('financialYear', () => {
  test.each([
    ['2026-04-01', '26-27'],
    ['2026-12-31', '26-27'],
    ['2027-01-01', '26-27'],
    ['2027-03-31', '26-27'],
    ['2027-04-01', '27-28'],
    ['2009-04-01', '09-10'],
    ['2099-04-01', '99-00'],
  ])('%s falls in %s', (date, fy) => {
    expect(financialYear(date)).toBe(fy);
  });

  test('changes at midnight in India, not in UTC', () => {
    expect(financialYear(istDate(new Date('2027-03-31T18:29:59Z')))).toBe('26-27');
    expect(financialYear(istDate(new Date('2027-03-31T18:30:00Z')))).toBe('27-28');
  });
});

test('istDayRange runs from midnight to midnight in India, end excluded', () => {
  const { start, end } = istDayRange('2027-04-01');
  expect(start.toISOString()).toBe('2027-03-31T18:30:00.000Z');
  expect(end.toISOString()).toBe('2027-04-01T18:30:00.000Z');
});

describe('ageLabel', () => {
  test.each([
    ['1992-06-15', '2026-12-23', '34 y'],
    ['2026-05-23', '2026-12-23', '7 m'],
    ['2026-05-24', '2026-12-23', '6 m'],
    ['2026-12-23', '2026-12-23', '0 m'],
    ['2025-12-24', '2026-12-23', '11 m'],
    ['2025-12-23', '2026-12-23', '1 y'],
    ['1990-12-24', '2026-12-23', '35 y'],
    ['1990-12-23', '2026-12-23', '36 y'],
    ['2024-02-29', '2027-02-28', '2 y'],
    ['2024-02-29', '2027-03-01', '3 y'],
  ])('born %s, on %s: %s', (dob, on, label) => {
    expect(ageLabel(dob, on)).toBe(label);
  });
});
