import { ValidationError } from './errors';

export type BillLine = {
  grossPaise: number;
  gstRateBp: number;
  discountable: boolean;
};

export type ComputedLine = {
  discountPaise: number;
  amountPaise: number;
  taxablePaise: number;
  taxPaise: number;
};

export type ComputedBill = {
  lines: ComputedLine[];
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  /** Total minus the exact sum of the lines; may be negative. */
  roundOffPaise: number;
  totalPaise: number;
};

/**
 * Works out discount, tax and total. Prices include tax, so tax is taken out of
 * the discounted amount and never added to it.
 */
export function computeBill(
  lines: BillLine[],
  discountPaise: number,
  taxed: boolean
): ComputedBill {
  const discounts = shareDiscount(lines, discountPaise);
  const bill: ComputedBill = {
    lines: [],
    subtotalPaise: 0,
    discountPaise,
    taxablePaise: 0,
    taxPaise: 0,
    roundOffPaise: 0,
    totalPaise: 0,
  };
  let amountSum = 0;

  lines.forEach(({ grossPaise, gstRateBp }, i) => {
    const amountPaise = grossPaise - discounts[i]!;
    const taxablePaise =
      taxed && gstRateBp > 0
        ? Math.round((amountPaise * 10000) / (10000 + gstRateBp))
        : amountPaise;
    const taxPaise = amountPaise - taxablePaise;
    bill.lines.push({
      discountPaise: discounts[i]!,
      amountPaise,
      taxablePaise,
      taxPaise,
    });
    bill.subtotalPaise += grossPaise;
    bill.taxablePaise += taxablePaise;
    bill.taxPaise += taxPaise;
    amountSum += amountPaise;
  });

  bill.totalPaise = Math.round(amountSum / 100) * 100;
  bill.roundOffPaise = bill.totalPaise - amountSum;
  return bill;
}

/** Pro rata by gross; leftover paise go to the largest fractions, earlier line first. */
function shareDiscount(lines: BillLine[], discountPaise: number): number[] {
  if (!Number.isSafeInteger(discountPaise) || discountPaise < 0) {
    throw new ValidationError('Enter a discount of zero or more.', 'discount');
  }
  const discountable = lines.reduce(
    (sum, line) => (line.discountable ? sum + line.grossPaise : sum),
    0
  );
  if (discountPaise > discountable) {
    throw new ValidationError(
      'The discount is more than the amount that can be discounted.',
      'discount'
    );
  }
  const shares = lines.map(() => 0);
  if (discountPaise === 0) return shares;

  // The product of two large amounts can pass the safe integer limit.
  const total = BigInt(discountable);
  const fractions: { line: number; remainder: bigint }[] = [];
  let leftover = discountPaise;
  lines.forEach((line, i) => {
    if (!line.discountable) return;
    const product = BigInt(discountPaise) * BigInt(line.grossPaise);
    shares[i] = Number(product / total);
    leftover -= shares[i]!;
    fractions.push({ line: i, remainder: product % total });
  });

  // Array sort is stable, so equal remainders keep their line order.
  fractions.sort((a, b) =>
    a.remainder === b.remainder ? 0 : a.remainder > b.remainder ? -1 : 1
  );
  for (const { line } of fractions.slice(0, leftover)) shares[line]! += 1;
  return shares;
}
