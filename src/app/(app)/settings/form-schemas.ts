import { z } from 'zod';

/** Text that may stay empty, which is stored as null. */
export const optionalTextSchema = z
  .string()
  .trim()
  .max(100, 'Use at most 100 characters.')
  .transform((text) => text || null);

/** From a box of several lines, which a form sends with `\r\n` at the end of each. */
export const linesSchema = z.string().transform((text) => text.replaceAll('\r\n', '\n'));

export const wholeNumberSchema = (min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,6}$/, `Enter a number from ${min} to ${max}.`)
    .transform(Number)
    .refine((value) => value >= min && value <= max, {
      error: `Enter a number from ${min} to ${max}.`,
    });

/** A checkbox in a form: absent when it is not ticked. */
export const checkboxSchema = z
  .literal('on')
  .optional()
  .transform((value) => value === 'on');
