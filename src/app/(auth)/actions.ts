'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { destroySession } from '@/auth/session';

export const signOut = authedAction('own-account', z.object({}), async ({ db }) => {
  await destroySession(db);
  redirect('/login');
});
