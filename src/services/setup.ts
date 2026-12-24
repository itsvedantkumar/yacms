import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ATTEMPT_WINDOW_MS } from '@/auth/login';
import type { Actor } from '@/auth/permissions';
import { type Client, createSession } from '@/auth/session';
import type { Db } from '@/db/client';
import { loginAttempts, users } from '@/db/schema';
import { ConflictError, ValidationError } from '@/domain/errors';
import { textSchema } from '@/domain/form-schemas';
import { logAudit } from './audit';
import { getSettings, updateSettings } from './settings';
import { insertUser } from './users';

/** The username of wrong codes in `login_attempts`. No real one has a colon. */
const ATTEMPTS_KEY = 'setup:';
const MAX_WRONG_CODES = 5;
const MIN_CODE_LENGTH = 8;

const detailsSchema = z.object({
  clinicName: textSchema('Enter the name of the clinic.'),
  pharmacyName: textSchema('Enter the name of the pharmacy.'),
  uhidPrefix: z.string(),
  fullName: textSchema('Enter your name.'),
  username: textSchema('Enter a username.'),
  password: z.string().min(1, 'Choose a password.'),
});
type SetupInput = { setupCode: string } & z.input<typeof detailsSchema>;

let isKnownSetUp = false;

/**
 * Whether anyone has a login, active or not. Only a yes is remembered: it stays true,
 * while a no can end at any moment, also through another server.
 */
export async function isSetUp(db: Db): Promise<boolean> {
  if (!isKnownSetUp) {
    const found = await db.select({ id: users.id }).from(users).limit(1);
    if (found.length > 0) isKnownSetUp = true;
  }
  return isKnownSetUp;
}

/** Whether `SETUP_CODE` is long enough to protect the setup. Without it nobody gets in. */
export function hasSetupCode(): boolean {
  return expectedCode() !== null;
}

/**
 * Names the clinic, makes its first owner and returns the token of a session. Anyone on
 * the internet can call this until there is an owner, so the setup code is checked before
 * anything else is looked at. Problems with the other fields are a `ZodError` or a
 * `ValidationError`.
 */
export async function setUpClinic(
  db: Db,
  { setupCode, ...details }: SetupInput,
  client: Client
): Promise<string> {
  await assertNotSetUp(db);
  await assertSetupCode(db, setupCode, client.ip);
  const { fullName, username, password, ...clinic } = detailsSchema.parse(details);

  return db.transaction(async (tx) => {
    // Of two setups at the same time, the second waits here and then finds an owner.
    await lockSetup(tx);
    await assertNotSetUp(tx);
    const login = { fullName, username, password, mustChangePassword: false };
    const id = await insertUser(tx, null, { ...login, role: 'owner' });
    const owner: Actor = { id, role: 'owner', name: fullName };
    await updateSettings(tx, owner, { ...(await getSettings(tx, owner)), ...clinic });
    await logAudit(tx, owner, 'setup', 'user', id);
    return createSession(tx, id, client);
  });
}

async function assertNotSetUp(db: Db): Promise<void> {
  if (await isSetUp(db)) {
    throw new ConflictError('This clinic is already set up. Go to the sign-in page.');
  }
}

/** Wrong codes count for the whole site: a stranger can change addresses. */
async function assertSetupCode(db: Db, typed: string, ip: string): Promise<void> {
  const expected = expectedCode();
  if (expected === null) {
    throw new ConflictError(
      'This site has no setup code yet. Reload the page to see how to add one.'
    );
  }
  if (!typed.trim()) throw new ValidationError('Enter the setup code.', 'setupCode');

  // The refusal is returned, not thrown: throwing here would undo the count.
  const refusal = await db.transaction(async (tx) => {
    // One at a time, so that guesses sent together count each other.
    await lockSetup(tx);
    const now = new Date();
    const recentWrongCodes = and(
      eq(loginAttempts.username, ATTEMPTS_KEY),
      eq(loginAttempts.succeeded, false),
      gt(loginAttempts.createdAt, new Date(now.getTime() - ATTEMPT_WINDOW_MS))
    );
    if ((await tx.$count(loginAttempts, recentWrongCodes)) >= MAX_WRONG_CODES) {
      return 'Too many wrong codes. Wait 15 minutes and try again.';
    }
    if (timingSafeEqual(sha256(typed.trim()), sha256(expected))) return null;
    const attempt = { username: ATTEMPTS_KEY, ip, succeeded: false, createdAt: now };
    await tx.insert(loginAttempts).values(attempt);
    return 'That is not the setup code.';
  });
  if (refusal) throw new ValidationError(refusal, 'setupCode');
}

function expectedCode(): string | null {
  const code = process.env.SETUP_CODE?.trim() ?? '';
  return code.length >= MIN_CODE_LENGTH ? code : null;
}

async function lockSetup(tx: Db): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(3, 0)`);
}

/** Gives both sides the same length, which `timingSafeEqual` requires. */
function sha256(text: string): Buffer {
  return createHash('sha256').update(text).digest();
}
