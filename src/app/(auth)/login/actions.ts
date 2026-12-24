'use server';

import { redirect } from 'next/navigation';
import { type ActionState, failedState } from '@/auth/action';
import { clientInfo } from '@/auth/client-info';
import { signInToDemo } from '@/auth/demo-login';
import { currentDevice, setDeviceCookie } from '@/auth/device';
import { signIn } from '@/auth/login';
import { safeNextPath } from '@/auth/next-path';
import { destroySession, setSessionCookie } from '@/auth/session';
import { getDb } from '@/db/client';

/** Without `authedAction`: nobody is signed in yet. */
export async function login(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  const username = form.get('username');
  const password = form.get('password');
  if (typeof username !== 'string' || typeof password !== 'string') return { ok: false };
  try {
    const db = await getDb();
    const device = await currentDevice();
    const client = await clientInfo();
    const token = await signIn(db, { username, password, device, ...client });
    // Someone may still be signed in on this computer.
    await destroySession(db);
    await setSessionCookie(token);
    await setDeviceCookie(device);
  } catch (error) {
    return failedState(error, 'login');
  }
  redirect(safeNextPath(form.get('next')));
}

/** The buttons of the public demo. Anywhere else the answer is "Not found." */
export async function demoSignIn(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  try {
    const db = await getDb();
    const token = await signInToDemo(db, String(form.get('role')), await clientInfo());
    await destroySession(db);
    await setSessionCookie(token);
  } catch (error) {
    return failedState(error, 'demoSignIn');
  }
  redirect('/');
}
