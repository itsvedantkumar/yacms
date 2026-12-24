import { and, eq, gt, inArray, isNotNull, lt, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { loginAttempts, users } from '@/db/schema';
import { ValidationError } from '@/domain/errors';
import { logAudit } from '@/services/audit';
import { DEVICE_DAYS } from './cookie';
import { hashDevice } from './device';
import { normalizeUsername, USERNAME_PATTERN, verifyPassword } from './password';
import { type Client, createSession } from './session';

/** How long a wrong try counts. */
export const ATTEMPT_WINDOW_MS = 15 * 60_000;
const MAX_PER_USERNAME = 5;
const MAX_PER_IP = 30;
const DAY_MS = 24 * 60 * 60_000;
const KNOWN_ADDRESS_MS = 30 * DAY_MS;
const KNOWN_DEVICE_MS = DEVICE_DAYS * DAY_MS;

const wrongLogin = () => new ValidationError('Wrong username or password.');

/** Checks the password and returns the token of a new session. `device`: see `device.ts`. */
export async function signIn(
  db: Db,
  input: { username: string; password: string; device?: string } & Client
): Promise<string> {
  const { password, device, ip, userAgent } = input;
  const username = normalizeUsername(input.username);
  // Nobody can have such a username, so there is nothing to look up or to count.
  if (!USERNAME_PATTERN.test(username)) throw wrongLogin();

  const attemptId = await startAttempt(db, username, ip, device);
  const [user] = await db.select().from(users).where(eq(users.username, username));
  const isRight = await verifyPassword(password, user?.passwordHash);

  const token = await db.transaction(async (tx) => {
    if (!user || !isRight) return undefined;
    // No row if the user was deactivated or got a new password in the meantime.
    const [current] = await tx
      .update(users)
      .set({ lastLoginAt: new Date() })
      .where(
        and(
          eq(users.id, user.id),
          eq(users.isActive, true),
          eq(users.passwordHash, user.passwordHash)
        )
      )
      .returning({ id: users.id });
    if (!current) return undefined;
    await attemptSucceeded(tx, attemptId);
    await deleteOldAttempts(tx);
    await logAudit(tx, user, 'login', 'user', user.id);
    return createSession(tx, user.id, { ip, userAgent });
  });
  if (token) return token;

  await logAudit(db, null, 'login.failed', 'user', user?.id);
  throw wrongLogin();
}

/**
 * Refuses when there were too many failures, else records this attempt as a failure
 * until it is proven right. That way guesses sent at the same time count each other.
 * It treats a username the same whether or not it exists.
 *
 * A stranger's guesses must not keep staff out. A browser where this user has signed in
 * before has five tries of its own. When they are used up, also by someone with a copy of its
 * cookie, it counts as any other browser: at an address where the user has signed in lately,
 * only that address's failures count.
 */
export async function startAttempt(
  db: Db,
  username: string,
  ip: string,
  device?: string
): Promise<number> {
  const deviceHash = device === undefined ? null : hashDevice(device);
  return db.transaction(async (tx) => {
    // One at a time per username and per address, always locked in this order.
    await tx.execute(sql`select pg_advisory_xact_lock(1, hashtext(${username}))`);
    await tx.execute(sql`select pg_advisory_xact_lock(2, hashtext(${ip}))`);

    const now = new Date();
    const count = (succeeded: boolean, withinMs: number, from: SQL | undefined) =>
      tx.$count(
        loginAttempts,
        and(
          from,
          eq(loginAttempts.succeeded, succeeded),
          gt(loginAttempts.createdAt, new Date(now.getTime() - withinMs))
        )
      );
    const failures = (from: SQL | undefined) => count(false, ATTEMPT_WINDOW_MS, from);

    const ofUser = eq(loginAttempts.username, username);
    const atAddress = eq(loginAttempts.ip, ip);
    const isRefused = async () => {
      if (deviceHash) {
        const inBrowser = and(ofUser, eq(loginAttempts.deviceHash, deviceHash));
        if (
          (await count(true, KNOWN_DEVICE_MS, inBrowser)) > 0 &&
          (await failures(inBrowser)) < MAX_PER_USERNAME
        ) {
          return false;
        }
      }
      const ofUserHere = and(ofUser, atAddress);
      const isKnownAddress = (await count(true, KNOWN_ADDRESS_MS, ofUserHere)) > 0;
      return (
        (await failures(isKnownAddress ? ofUserHere : ofUser)) >= MAX_PER_USERNAME ||
        (await failures(atAddress)) >= MAX_PER_IP
      );
    };
    if (await isRefused()) {
      throw new ValidationError(
        'Too many wrong tries. Wait 15 minutes, or ask the owner to reset your password.'
      );
    }
    const [attempt] = await tx
      .insert(loginAttempts)
      .values({ username, ip, deviceHash, succeeded: false, createdAt: now })
      .returning({ id: loginAttempts.id });
    return attempt.id;
  });
}

export async function attemptSucceeded(db: Db, attemptId: number): Promise<void> {
  await db
    .update(loginAttempts)
    .set({ succeeded: true })
    .where(eq(loginAttempts.id, attemptId));
}

/** Makes strangers of the browsers where this user has signed in. */
export async function forgetDevices(tx: Db, username: string): Promise<void> {
  await tx
    .update(loginAttempts)
    .set({ deviceHash: null })
    .where(
      and(eq(loginAttempts.username, username), isNotNull(loginAttempts.deviceHash))
    );
}

/** Those that `startAttempt` no longer looks at. */
async function deleteOldAttempts(tx: Db): Promise<void> {
  const before = (ms: number) => lt(loginAttempts.createdAt, new Date(Date.now() - ms));
  const old = tx
    .select({ id: loginAttempts.id })
    .from(loginAttempts)
    .where(
      or(
        and(eq(loginAttempts.succeeded, false), before(ATTEMPT_WINDOW_MS)),
        before(KNOWN_DEVICE_MS)
      )
    )
    // Another sign-in may be deleting the same ones: nobody waits for that.
    .for('update', { skipLocked: true });
  await tx.delete(loginAttempts).where(inArray(loginAttempts.id, old));
}
