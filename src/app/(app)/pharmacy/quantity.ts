import { z } from 'zod';

const MAX = 9999;

/** A typed whole number from 1 to 9999. */
export const quantitySchema = z.string().transform((text, context) => {
  const qty = typedQuantity(text);
  if (qty > 0) return qty;
  context.addIssue({ code: 'custom', message: 'Enter a number from 1 to 9999.' });
  return z.NEVER;
});

/** For live totals: zero while the box does not hold a quantity. */
export function typedQuantity(text: string): number {
  const qty = /^\d+$/.test(text.trim()) ? Number(text) : 0;
  return qty <= MAX ? qty : 0;
}
