import { z } from 'zod';
import { ValidationError } from './errors';
import { rupeesToPaise } from './money';

/** Building blocks for the Zod schemas of server actions. */

/** Text that must be filled in. */
export const textSchema = (missing: string, max = 100) =>
  z.string().trim().min(1, missing).max(max, `Use at most ${max} characters.`);

export const idSchema = z.coerce.number().int().positive();

/** From `useRequestId()`: makes a repeated submit harmless. */
export const requestIdSchema = z.uuid();

/** An amount typed in rupees, as paise. Use with `MoneyInput`. */
export const rupeesSchema = z.string().transform((text, context) => {
  try {
    return rupeesToPaise(text);
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    context.addIssue({ code: 'custom', message: error.message });
    return z.NEVER;
  }
});

/** The same, where an empty box means zero, as in `DiscountFields`. */
export const optionalRupeesSchema = z
  .string()
  .transform((text) => text.trim() || '0')
  .pipe(rupeesSchema);

export const paymentModeSchema = z.enum(['cash', 'upi', 'card', 'bank'], {
  error: 'Choose how it is paid.',
});

/** One entry of what `paymentsInput` sends. */
export const paymentSchema = z
  .object({
    mode: paymentModeSchema,
    amount: rupeesSchema,
    reference: z.string().max(100, 'Use at most 100 characters.'),
  })
  .transform(({ amount, ...rest }) => ({ ...rest, amountPaise: amount }));

/** A reason or note that must be filled in. */
export const reasonSchema = z
  .string()
  .trim()
  .min(1, 'Write the reason.')
  .max(300, 'Use at most 300 characters.');
