import { z } from 'zod';
import type { Birth } from '@/services/patients';

/** What `PatientFields` sends, turned into the input of the patient services. */
export const patientSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter the patient's name.")
      .max(100, 'Use at most 100 characters.'),
    sex: z
      .enum(['male', 'female', 'other'])
      .nullable()
      .transform((sex, context) => {
        if (sex) return sex;
        context.addIssue({ code: 'custom', message: 'Choose male, female or other.' });
        return z.NEVER;
      }),
    years: z.string().trim(),
    months: z.string().trim(),
    dob: z.string(),
    // Typed with spaces or the country code, it is still the same number.
    phone: z
      .string()
      .transform((text) => text.replace(/[\s-]/g, '').replace(/^\+91/, '')),
    address: z.string().trim().max(300, 'Use at most 300 characters.'),
    guardianName: z.string().trim().max(100, 'Use at most 100 characters.'),
  })
  .refine(({ years, months, dob }) => dob || years || months, {
    path: ['age'],
    error: 'Enter the age.',
    // Also when the name is missing, so that all problems show at once.
    when: () => true,
  })
  // The service checks the ranges.
  .transform(({ years, months, dob, ...details }) => {
    const birth: Birth = dob ? { dob } : { years: Number(years), months: Number(months) };
    return { ...details, birth };
  });
