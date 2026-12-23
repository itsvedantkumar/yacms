'use server';

import { redirect } from 'next/navigation';
import { type ActionState, failedState } from '@/auth/action';
import { clientInfo } from '@/auth/client-info';
import { signIn } from '@/auth/login';
import { safeNextPath } from '@/auth/next-path';
import { destroySession, setSessionCookie } from '@/auth/session';
import { getDb } from '@/db/client';

/** The only action without `authedAction`: nobody is signed in yet. */
export async function login(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  const username = form.get('username');
  const password = form.get('password');
  if (typeof username !== 'string' || typeof password !== 'string') return { ok: false };
  try {
    const db = await getDb();
    const token = await signIn(db, { username, password, ...(await clientInfo()) });
    // Someone may still be signed in on this computer.
    await destroySession(db);
    await setSessionCookie(token);
  } catch (error) {
    return failedState(error, 'login');
  }
  redirect(safeNextPath(form.get('next')));
}
