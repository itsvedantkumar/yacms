import { z } from 'zod';

const optionalText = z.string().trim().max(100, 'Use at most 100 characters.');

/** What `StayFields` sends. */
export const staySchema = z.object({
  doctorId: z.coerce.number().int().positive('Choose the doctor.'),
  room: optionalText,
  attendantName: optionalText,
  // Typed with spaces or the country code, it is still the same number.
  attendantPhone: z
    .string()
    .transform((text) => text.replace(/[\s-]/g, '').replace(/^\+91/, '')),
});
