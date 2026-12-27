import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { type Db, getDb } from '@/db/client';
import { clinicSettings, doctors, sessions, users } from '@/db/schema';
import { cookieFlags, SESSION_HOURS, sessionCookieName } from './cookie';
import { type Actor, toActor } from './permissions';

/** Where a login comes from. */
export type Client = { ip: string; userAgent: string };

/**
 * The signed-in user, or a redirect to `/login`. Call it in every page, layout and
 * route handler; actions get it from `authedAction`. A user with a temporary password
 * is sent to `/choose-password` unless `allowTemporaryPassword` is set, which only
 * that page and the own-account actions do.
 */
export async function requireUser({
  allowTemporaryPassword = false,
} = {}): Promise<Actor> {
  const user = await loadUser();
  if (!user) redirect('/login');
  if (user.mustChangePassword && !allowTemporaryPassword) redirect('/choose-password');
  return toActor(user, user);
}

/** Whether the signed-in user can go nowhere before choosing a password. */
export async function hasTemporaryPassword(): Promise<boolean> {
  return (await loadUser())?.mustChangePassword ?? false;
}

/** The same actor without a session, for work done in someone's name. */
export async function loadActor(db: Db, userId: number): Promise<Actor | undefined> {
  const [user] = await db
    .select(actorColumns)
    .from(users)
    .leftJoin(doctors, isActiveDoctor)
    .where(and(eq(users.id, userId), eq(users.isActive, true)));
  return user && toActor(user, user);
}

/** A doctor taken off the list gives the login nothing any more, from the next request on. */
export const isActiveDoctor = and(
  eq(doctors.id, users.doctorId),
  eq(doctors.isActive, true)
);

/**
 * What `toActor` needs, in one query with `doctors` joined by `isActiveDoctor`: the setting
 * must hold from the next request on.
 */
export const actorColumns = {
  id: users.id,
  role: users.role,
  fullName: users.fullName,
  doctorId: doctors.id,
  staffBilling: sql<boolean>`(select ${clinicSettings.staffBilling} from ${clinicSettings})`,
};

// Cached for one render, so a layout and its page share one query.
const loadUser = cache(async () => {
  const token = await readToken();
  if (!token) return undefined;
  const db = await getDb();
  const [user] = await db
    .select({ ...actorColumns, mustChangePassword: users.mustChangePassword })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(doctors, isActiveDoctor)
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
  const flags = { ...cookieFlags(), maxAge: SESSION_HOURS * 60 * 60 };
  (await cookies()).set(sessionCookieName(), token, flags);
}

/** Ends the session of the current browser. */
export async function destroySession(db: Db): Promise<void> {
  const token = await readToken();
  if (token) await db.delete(sessions).where(eq(sessions.id, sessionId(token)));
  const flags = { ...cookieFlags(), maxAge: 0 };
  (await cookies()).set(sessionCookieName(), '', flags);
}

async function readToken(): Promise<string | undefined> {
  return (await cookies()).get(sessionCookieName())?.value;
}

function sessionId(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
