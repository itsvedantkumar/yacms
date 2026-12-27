import { z } from 'zod';
import { ValidationError } from '@/domain/errors';
import { rupeesSchema, textSchema } from '@/domain/form-schemas';
import { parseExpiry, parseMfgMonth } from '@/domain/stock';
import { quantitySchema } from '../quantity';

const monthSchema = (parse: (text: string) => string) =>
  z.string().transform((typed, context) => {
    try {
      return parse(typed);
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      context.addIssue({ code: 'custom', message: error.message });
      return z.NEVER;
    }
  });

export const mfgDateSchema = monthSchema(parseMfgMonth);

/** What `BatchFields` has, as typed. */
export const batchShape = {
  batchNo: textSchema('Enter the batch number.'),
  mfgDate: mfgDateSchema,
  expiry: monthSchema(parseExpiry),
  packs: quantitySchema,
  packSize: quantitySchema,
  packMrp: rupeesSchema,
};
