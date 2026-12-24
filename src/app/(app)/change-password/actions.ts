'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { clientInfo } from '@/auth/client-info';
import { setSessionCookie } from '@/auth/session';
import { changeOwnPassword } from '@/services/users';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(128),
    newPassword: z.string().min(1, 'Enter a new password.'),
    repeatPassword: z.string(),
  })
  .refine((input) => input.newPassword === input.repeatPassword, {
    path: ['repeatPassword'],
    error: 'The two new passwords are not the same.',
  });

export const changePassword = authedAction(
  'own-account',
  schema,
  async ({ db, actor, input }) => {
    await setSessionCookie(await changeOwnPassword(db, actor, input, await clientInfo()));
    redirect('/');
  }
);
