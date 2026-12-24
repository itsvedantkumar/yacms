import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { loginAttempts, users } from '@/db/schema';
import { DEMO_STAFF, isPublicDemo } from '@/domain/demo';
import { NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from '@/services/audit';
import { ATTEMPT_WINDOW_MS } from './login';
import type { Role } from './permissions';
import { type Client, createSession } from './session';

/** The username of these sign-ins in `login_attempts`. No real one has a colon. */
const ATTEMPTS_KEY = 'demo:';
const MAX_PER_IP = 20;

const isRole = (role: string): role is Role => Object.hasOwn(DEMO_STAFF, role);

/**
 * Whether every login is one of the four made-up people: by username, and by name too,
 * because a real clinic may well have an "owner" and a "pharmacy".
 */
export async function hasOnlyDemoLogins(db: Db): Promise<boolean> {
  const { username, fullName } = users;
  const logins = await db.select({ username, fullName }).from(users);
  return logins.every((login) =>
    Object.values(DEMO_STAFF).some(
      (made) => made.username === login.username && made.fullName === login.fullName
    )
  );
}

/**
 * Whether anyone may sign in without a password. `DEMO_PUBLIC` alone is not enough: it could
 * be set by mistake, and an older deployment keeps it when the database is a clinic's by now.
 */
export async function isOpenDemo(db: Db): Promise<boolean> {
  return (
    isPublicDemo() && process.env.DEMO_BANNER === '1' && (await hasOnlyDemoLogins(db))
  );
}

/**
 * Signs in without a password and returns the token of a new session. Only in the public
 * demo, and only as one of its four made-up people.
 */
export async function signInToDemo(
  db: Db,
  role: string,
  client: Client
): Promise<string> {
  if (!isRole(role) || !(await isOpenDemo(db))) throw new NotFoundError();

  return db.transaction(async (tx) => {
    // One at a time per address, so that sign-ins sent together count each other.
    await tx.execute(sql`select pg_advisory_xact_lock(2, hashtext(${client.ip}))`);
    const now = new Date();
    const recent = and(
      eq(loginAttempts.username, ATTEMPTS_KEY),
      eq(loginAttempts.ip, client.ip),
      gt(loginAttempts.createdAt, new Date(now.getTime() - ATTEMPT_WINDOW_MS))
    );
    if ((await tx.$count(loginAttempts, recent)) >= MAX_PER_IP) {
      throw new ValidationError(
        'The demo was opened too often from here. Wait 15 minutes and try again.'
      );
    }
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.username, DEMO_STAFF[role].username), eq(users.isActive, true))
      );
    if (!user) throw new NotFoundError();

    // Not a failure, which would count against signing in with a password.
    const attempt = { username: ATTEMPTS_KEY, ip: client.ip, succeeded: true };
    await tx.insert(loginAttempts).values({ ...attempt, createdAt: now });
    await logAudit(tx, user, 'login', 'user', user.id);
    return createSession(tx, user.id, client);
  });
}
