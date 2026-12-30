'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { sealText } from '@/auth/sealed-text';

const TOO_SHORT = 'Type at least 2 letters or numbers.';

/** Goes to all that match, or to the form for a new patient, without the text in an address. */
export const openSearch = authedAction(
  'patient.read',
  z.object({
    text: z.string().trim().min(2, TOO_SHORT).max(60, 'This is too long.'),
    to: z.enum(['/patients', '/patients/new']).default('/patients'),
  }),
  async ({ input: { text, to } }) => redirect(`${to}?s=${await sealText(text)}`)
);
