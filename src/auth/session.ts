import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { type Db, getDb } from '@/db/client';
import { sessions, users } from '@/db/schema';
import { SESSION_HOURS, sessionCookieFlags, sessionCookieName } from './cookie';
import type { Actor } from './permissions';

/** Where a login comes from. */
export type Client = { ip: string; userAgent: string };

/**
 * The signed-in user, or a redirect to `/login`. Call it in every page, layout and
 * route handler; actions get it from `authedAction`. A user with a temporary password
 * is sent to `/change-password` unless `allowTemporaryPassword` is set, which only
 * that page and the own-account actions do.
 */
export async function requireUser({
  allowTemporaryPassword = false,
} = {}): Promise<Actor> {
  const user = await loadUser();
  if (!user) redirect('/login');
  if (user.mustChangePassword && !allowTemporaryPassword) redirect('/change-password');
  return { id: user.id, role: user.role, name: user.fullName };
}

/** Whether the signed-in user can go nowhere before choosing a password. */
export async function hasTemporaryPassword(): Promise<boolean> {
  return (await loadUser())?.mustChangePassword ?? false;
}

// Cached for one render, so a layout and its page share one query.
const loadUser = cache(async () => {
  const token = await readToken();
  if (!token) return undefined;
  const db = await getDb();
  const [user] = await db
    .select({
      id: users.id,
      role: users.role,
      fullName: users.fullName,
      mustChangePassword: users.mustChangePassword,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.id, sessionId(token)),
        gt(sessions.expiresAt, new Date()),
        eq(users.isActive, true)
      )
    );
  return user;
});

/** Saves a new session and returns the token for `setSessionCookie`. */
export async function createSession(
  db: Db,
  userId: number,
  client: Client
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60_000);
  await db
    .insert(sessions)
    .values({ id: sessionId(token), userId, expiresAt, ...client });
  return token;
}

export async function setSessionCookie(token: string): Promise<void> {
  const flags = { ...sessionCookieFlags(), maxAge: SESSION_HOURS * 60 * 60 };
  (await cookies()).set(sessionCookieName(), token, flags);
}

/** Ends the session of the current browser. */
export async function destroySession(db: Db): Promise<void> {
  const token = await readToken();
  if (token) await db.delete(sessions).where(eq(sessions.id, sessionId(token)));
  const flags = { ...sessionCookieFlags(), maxAge: 0 };
  (await cookies()).set(sessionCookieName(), '', flags);
}

async function readToken(): Promise<string | undefined> {
  return (await cookies()).get(sessionCookieName())?.value;
}

function sessionId(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
