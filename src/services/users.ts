import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { attemptSucceeded, forgetDevices, startAttempt } from '@/auth/login';
import {
  assertPasswordRules,
  hashPassword,
  normalizeUsername,
  USERNAME_PATTERN,
  verifyPassword,
} from '@/auth/password';
import { type Actor, assertCan, type Role } from '@/auth/permissions';
import { type Client, createSession } from '@/auth/session';
import type { Db } from '@/db/client';
import { loginAttempts, sessions, users } from '@/db/schema';
import { assertNotPublicDemo } from '@/domain/demo';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from './audit';

/**
 * Wrong tries in the change-password form are counted apart from those at sign-in, which
 * anyone can make: a stranger must not keep someone from replacing a stolen password. No
 * username has a colon.
 */
const changeFormKey = (username: string) => `change:${username}`;

type NewUser = { username: string; fullName: string; role: Role; password: string };

/** Adds a staff login with a temporary password. */
export async function createUser(db: Db, actor: Actor, input: NewUser): Promise<number> {
  assertCan(actor, 'user.manage');
  assertNotPublicDemo();
  return insertUser(db, actor, input);
}

/**
 * The writer behind `createUser`. Scripts call it directly, with `null` for `by`,
 * because the first user of a new database is created by nobody.
 */
export async function insertUser(
  db: Db,
  by: { id: number } | null,
  {
    role,
    password,
    mustChangePassword = true,
    ...input
  }: NewUser & {
    mustChangePassword?: boolean;
  }
): Promise<number> {
  const username = normalizeUsername(input.username);
  if (!USERNAME_PATTERN.test(username)) {
    throw new ValidationError(
      'Username must be 3 to 30 letters, numbers, dots, dashes or underscores, without spaces.',
      'username'
    );
  }
  const fullName = input.fullName.trim();
  if (!fullName) throw new ValidationError('Enter the full name.', 'fullName');
  assertPasswordRules(password, username, 'password');
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ username, fullName, role, passwordHash, mustChangePassword })
      .onConflictDoNothing({ target: users.username })
      .returning({ id: users.id });
    if (!user) throw new ValidationError('This username is already taken.', 'username');
    await logAudit(tx, by, 'user.create', 'user', user.id, { role });
    return user.id;
  });
}

export async function listUsers(db: Db, actor: Actor) {
  assertCan(actor, 'user.manage');
  return db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      isActive: users.isActive,
      mustChangePassword: users.mustChangePassword,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .orderBy(desc(users.isActive), asc(users.fullName));
}

/**
 * Sets a temporary password, signs the user out, forgets the user's browsers and ends a
 * "too many tries" lock.
 */
export async function resetPassword(
  db: Db,
  actor: Actor,
  { userId, password }: { userId: number; password: string }
): Promise<void> {
  assertCan(actor, 'user.manage');
  assertNotPublicDemo();
  const { username } = await findUser(db, userId);
  assertPasswordRules(password, username, 'password');
  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: true })
      .where(eq(users.id, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx
      .delete(loginAttempts)
      .where(
        and(
          inArray(loginAttempts.username, [username, changeFormKey(username)]),
          eq(loginAttempts.succeeded, false)
        )
      );
    await forgetDevices(tx, username);
    await logAudit(tx, actor, 'user.reset_password', 'user', userId);
  });
}

export async function setActive(
  db: Db,
  actor: Actor,
  { userId, isActive }: { userId: number; isActive: boolean }
): Promise<void> {
  assertCan(actor, 'user.manage');
  assertNotPublicDemo();
  await db.transaction(async (tx) => {
    const { username } = await findUser(tx, userId);
    if (!isActive) await assertNotLastOwner(tx, userId);
    await tx.update(users).set({ isActive }).where(eq(users.id, userId));
    if (!isActive) {
      await tx.delete(sessions).where(eq(sessions.userId, userId));
      await forgetDevices(tx, username);
    }
    const action = isActive ? 'user.activate' : 'user.deactivate';
    await logAudit(tx, actor, action, 'user', userId);
  });
}

export async function setRole(
  db: Db,
  actor: Actor,
  { userId, role }: { userId: number; role: Role }
): Promise<void> {
  assertCan(actor, 'user.manage');
  assertNotPublicDemo();
  await db.transaction(async (tx) => {
    await findUser(tx, userId);
    if (role !== 'owner') await assertNotLastOwner(tx, userId);
    await tx.update(users).set({ role }).where(eq(users.id, userId));
    await logAudit(tx, actor, 'user.set_role', 'user', userId, { role });
  });
}

/**
 * For any signed-in user, so there is no permission to check. Ends all of the user's
 * sessions and returns the token of a new one. Wrong tries are limited as at sign-in:
 * whoever finds a computer signed in must not be able to guess the password there.
 */
export async function changeOwnPassword(
  db: Db,
  actor: Actor,
  { currentPassword, newPassword }: { currentPassword: string; newPassword: string },
  client: Client
): Promise<string> {
  assertNotPublicDemo();
  const { username, passwordHash: oldHash } = await findUser(db, actor.id);
  const attemptId = await startAttempt(db, changeFormKey(username), client.ip);
  const wrongPassword = () =>
    new ValidationError('The current password is wrong.', 'currentPassword');
  if (!(await verifyPassword(currentPassword, oldHash))) throw wrongPassword();
  await attemptSucceeded(db, attemptId);
  assertPasswordRules(newPassword, username, 'newPassword');
  if (newPassword.trim() === currentPassword.trim()) {
    throw new ValidationError(
      'Choose a password different from the current one.',
      'newPassword'
    );
  }
  const passwordHash = await hashPassword(newPassword);

  return db.transaction(async (tx) => {
    const changed = await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: false })
      // Not if the owner has reset it since it was checked above.
      .where(and(eq(users.id, actor.id), eq(users.passwordHash, oldHash)))
      .returning({ id: users.id });
    if (changed.length === 0) throw wrongPassword();
    await tx.delete(sessions).where(eq(sessions.userId, actor.id));
    await logAudit(tx, actor, 'user.change_password', 'user', actor.id);
    return createSession(tx, actor.id, client);
  });
}

async function findUser(db: Db, userId: number) {
  const [user] = await db
    .select({ username: users.username, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) throw new NotFoundError('Staff member not found.');
  return user;
}

/**
 * Locks every active owner, so that two owners removed at the same moment are handled
 * one after the other and the second is refused. This lock strength still lets others
 * write rows that refer to these users.
 */
async function assertNotLastOwner(tx: Db, userId: number): Promise<void> {
  const owners = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'owner'), eq(users.isActive, true)))
    .orderBy(users.id)
    .for('no key update');
  if (owners.length === 1 && owners[0].id === userId) {
    throw new ConflictError(
      'This is the only owner. Make another staff member an owner first.'
    );
  }
}
