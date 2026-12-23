import { expect, test } from 'vitest';
import { toCsv } from '@/domain/csv';

/** The one data cell of a file with one column. */
const cell = (value: string | number | null) => toCsv(['A'], [[value]]).split('\r\n')[1];

test('a file has a header, one line per row and a mark for Excel', () => {
  expect(toCsv(['Bill', 'Total'], [['OPD/26-27/000001', 500]])).toBe(
    '\uFEFFBill,Total\r\nOPD/26-27/000001,500\r\n'
  );
});

test.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1+1', ' =1+1'])(
  'a text like %j cannot run as a formula',
  (text) => expect(cell(text)).toBe(`'${text}`)
);

test('a formula with a comma is made harmless and quoted', () => {
  expect(cell('=HYPERLINK("x","y")')).toBe('"\'=HYPERLINK(""x"",""y"")"');
});

test('commas, quotes and line breaks stay in one cell', () => {
  expect(cell('Rao, "Asha"')).toBe('"Rao, ""Asha"""');
  expect(toCsv(['A'], [['two\nlines']])).toContain('"two\nlines"');
});

test('numbers stay numbers, also below zero', () => {
  expect(cell(-100.5)).toBe('-100.5');
  expect(cell(null)).toBe('');
});
