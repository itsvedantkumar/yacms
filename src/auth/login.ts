import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { loginAttempts, users } from '@/db/schema';
import { ValidationError } from '@/domain/errors';
import { logAudit } from '@/services/audit';
import { normalizeUsername, USERNAME_PATTERN, verifyPassword } from './password';
import { type Client, createSession } from './session';

/** How long a wrong try counts. */
export const ATTEMPT_WINDOW_MS = 15 * 60_000;
const MAX_PER_USERNAME = 5;
const MAX_PER_IP = 30;
const KNOWN_ADDRESS_MS = 30 * 24 * 60 * 60_000;

const wrongLogin = () => new ValidationError('Wrong username or password.');

/** Checks the password and returns the token of a new session. */
export async function signIn(
  db: Db,
  input: { username: string; password: string } & Client
): Promise<string> {
  const { password, ip, userAgent } = input;
  const username = normalizeUsername(input.username);
  // Nobody can have such a username, so there is nothing to look up or to count.
  if (!USERNAME_PATTERN.test(username)) throw wrongLogin();

  const attemptId = await startAttempt(db, username, ip);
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
 * Where the user has signed in lately, only that address's own failures count for the
 * username: a stranger's guesses must not keep staff out at the clinic.
 */
export async function startAttempt(
  db: Db,
  username: string,
  ip: string
): Promise<number> {
  return db.transaction(async (tx) => {
    // One at a time per username and per address, always locked in this order.
    await tx.execute(sql`select pg_advisory_xact_lock(1, hashtext(${username}))`);
    await tx.execute(sql`select pg_advisory_xact_lock(2, hashtext(${ip}))`);

    const now = new Date();
    const recentFailure = and(
      eq(loginAttempts.succeeded, false),
      gt(loginAttempts.createdAt, new Date(now.getTime() - ATTEMPT_WINDOW_MS))
    );
    const byIp = and(eq(loginAttempts.ip, ip), recentFailure);
    const isKnownAddress =
      (await tx.$count(
        loginAttempts,
        and(
          eq(loginAttempts.username, username),
          eq(loginAttempts.ip, ip),
          eq(loginAttempts.succeeded, true),
          gt(loginAttempts.createdAt, new Date(now.getTime() - KNOWN_ADDRESS_MS))
        )
      )) > 0;
    const byUsername = and(
      eq(loginAttempts.username, username),
      isKnownAddress ? byIp : recentFailure
    );
    if (
      (await tx.$count(loginAttempts, byUsername)) >= MAX_PER_USERNAME ||
      (await tx.$count(loginAttempts, byIp)) >= MAX_PER_IP
    ) {
      throw new ValidationError(
        'Too many wrong tries. Wait 15 minutes, or ask the owner to reset your password.'
      );
    }
    const [attempt] = await tx
      .insert(loginAttempts)
      .values({ username, ip, succeeded: false, createdAt: now })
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
