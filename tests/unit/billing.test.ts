import { describe, expect, test } from 'vitest';
import { computeBill, type BillLine } from '@/domain/billing';
import { ValidationError } from '@/domain/errors';

const line = (grossPaise: number, extra: Partial<BillLine> = {}): BillLine => ({
  grossPaise,
  gstRateBp: 0,
  discountable: true,
  ...extra,
});
const discounts = (lines: BillLine[], discount: number) =>
  computeBill(lines, discount, false).lines.map((l) => l.discountPaise);

describe('discount', () => {
  test('is shared in proportion to each line', () => {
    expect(discounts([line(33300), line(33300), line(33400)], 10000)).toEqual([
      3330, 3330, 3340,
    ]);
  });

  test('gives leftover paise to the largest fractions first', () => {
    // Exact shares: 1.25, 3.75, 5.00.
    expect(discounts([line(100), line(300), line(400)], 10)).toEqual([1, 4, 5]);
  });

  test('breaks a tie between fractions by the lower line number', () => {
    expect(discounts([line(100), line(100), line(100)], 100)).toEqual([34, 33, 33]);
    expect(discounts([line(100), line(100), line(100)], 200)).toEqual([67, 67, 66]);
  });

  test('skips lines that cannot be discounted', () => {
    const bill = computeBill(
      [line(50000, { discountable: false }), line(10000)],
      10000,
      false
    );
    expect(bill.lines.map((l) => l.discountPaise)).toEqual([0, 10000]);
    expect(bill.totalPaise).toBe(50000);
  });

  test('stays exact on amounts whose product is beyond a safe integer', () => {
    const gross = [123456789, 987654321, 555555557];
    const result = discounts(
      gross.map((g) => line(g)),
      999999999
    );
    // floor(999999999 * gross / 1666666667), leftover paisa to line 2.
    const total = 1666666667n;
    const floors = gross.map((g) => Number((999999999n * BigInt(g)) / total));
    expect(result.reduce((a, b) => a + b)).toBe(999999999);
    result.forEach((d, i) => expect([0, 1]).toContain(d - floors[i]!));
  });

  test.each([
    ['above the discountable total', 10001],
    ['negative', -1],
    ['a fraction of a paisa', 0.5],
    ['not a number', NaN],
  ])('is refused when %s', (_name, discount) => {
    const lines = [line(10000), line(50000, { discountable: false })];
    expect(() => computeBill(lines, discount, false)).toThrow(ValidationError);
  });
});

describe('tax', () => {
  test('is taken out of the price on a taxed bill', () => {
    const bill = computeBill([line(10500, { gstRateBp: 500 })], 0, true);
    expect(bill.lines[0]).toEqual({
      discountPaise: 0,
      amountPaise: 10500,
      taxablePaise: 10000,
      taxPaise: 500,
    });
    expect(bill).toMatchObject({
      taxablePaise: 10000,
      taxPaise: 500,
      totalPaise: 10500,
    });
  });

  test('is worked out after the discount, line by line', () => {
    const bill = computeBill(
      [line(21000, { gstRateBp: 500 }), line(10000)],
      // 7000 falls on the first line and 3333.33… on the second.
      10333,
      true
    );
    const [medicine, exempt] = bill.lines;
    expect(medicine!.amountPaise).toBe(medicine!.taxablePaise + medicine!.taxPaise);
    expect(medicine!.taxablePaise).toBe(
      Math.round((medicine!.amountPaise * 10000) / 10500)
    );
    expect(exempt!.taxPaise).toBe(0);
    expect(exempt!.taxablePaise).toBe(exempt!.amountPaise);
  });

  test('is zero on an untaxed bill whatever the line rate', () => {
    const bill = computeBill([line(10500, { gstRateBp: 500 })], 0, false);
    expect(bill).toMatchObject({ taxablePaise: 10500, taxPaise: 0 });
  });
});

describe('total', () => {
  test.each([
    [3555, 3600, 45],
    [3550, 3600, 50],
    [3549, 3500, -49],
    [3500, 3500, 0],
  ])('%d paise becomes %d with round off %d', (gross, totalPaise, roundOffPaise) => {
    expect(computeBill([line(gross)], 0, false)).toMatchObject({
      subtotalPaise: gross,
      totalPaise,
      roundOffPaise,
    });
  });

  test('is zero for a free visit and for a fully discounted bill', () => {
    const zero = { taxablePaise: 0, taxPaise: 0, roundOffPaise: 0, totalPaise: 0 };
    expect(computeBill([line(0)], 0, true)).toMatchObject(zero);
    expect(computeBill([line(3555, { gstRateBp: 500 })], 3555, true)).toMatchObject({
      ...zero,
      subtotalPaise: 3555,
      discountPaise: 3555,
    });
  });
});
