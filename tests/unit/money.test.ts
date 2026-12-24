import { describe, expect, test } from 'vitest';
import { ValidationError } from '@/domain/errors';
import { amountInWords, formatINR, rupeesToPaise } from '@/domain/money';

describe('rupeesToPaise', () => {
  test.each([
    ['500', 50000],
    ['500.5', 50050],
    ['1,250.00', 125000],
    ['1,250.50', 125050],
    ['1,25,000', 12500000],
    ['125,000', 12500000],
    ['0', 0],
    ['0.05', 5],
    // 1.15 * 100 is 114.99999999999999 in floating point.
    ['1.15', 115],
    ['  500 ', 50000],
  ])('reads %j as %d paise', (input, paise) => {
    expect(rupeesToPaise(input)).toBe(paise);
  });

  test.each([
    ['letters', 'abc'],
    ['nothing', ''],
    ['only spaces', '   '],
    ['a negative amount', '-5'],
    ['three decimals', '1.005'],
    ['a dangling point', '500.'],
    ['a misplaced comma', '12,50'],
    ['only a comma', ','],
    ['two points', '1.2.3'],
    ['scientific notation', '1e3'],
    ['hexadecimal', '0x10'],
    ['more than a number can hold exactly', '99999999999999999'],
  ])('refuses %s', (_name, input) => {
    expect(() => rupeesToPaise(input)).toThrow(ValidationError);
  });
});

test('formatINR groups the Indian way and shows paise only when there are any', () => {
  expect(formatINR(125000)).toBe('₹1,250');
  expect(formatINR(12500000)).toBe('₹1,25,000');
  expect(formatINR(125050)).toBe('₹1,250.50');
  expect(formatINR(5)).toBe('₹0.05');
  expect(formatINR(0)).toBe('₹0');
  // A minus sign and a word joiner: a hyphen lets the line break before the amount.
  expect(formatINR(-45)).toBe('\u2212\u2060₹0.45');
  expect(formatINR(-0)).toBe('₹0');
});

test('amountInWords spells rupees and paise in the Indian system', () => {
  expect(amountInWords(50000)).toBe('Five Hundred Rupees Only');
  expect(amountInWords(12500000)).toBe('One Lakh Twenty Five Thousand Rupees Only');
  expect(amountInWords(125050)).toBe(
    'One Thousand Two Hundred Fifty Rupees And Fifty Paise Only'
  );
  expect(amountInWords(0)).toBe('Zero Rupees Only');
});
