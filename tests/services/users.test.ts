import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { signIn } from '@/auth/login';
import { hashPassword, verifyPassword } from '@/auth/password';
import type { Actor, Role } from '@/auth/permissions';
import { createSession } from '@/auth/session';
import type { Db } from '@/db/client';
import { auditLog, loginAttempts, sessions, users } from '@/db/schema';
import { ConflictError, ForbiddenError, NotFoundError } from '@/domain/errors';
import {
  changeOwnPassword,
  createUser,
  listUsers,
  resetPassword,
  setActive,
  setRole,
} from '@/services/users';
import { createTestDb, type TestDb } from '../helpers/db';

const PASSWORD = 'correct horse 1';
const CLIENT = { ip: '10.0.0.1', userAgent: 'test' };
let testDb: TestDb;
let db: Db;
let passwordHash: string;
let owner: Actor;
let staff: Actor;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  passwordHash = await hashPassword(PASSWORD);
});
afterAll(() => testDb.close());

beforeEach(async () => {
  await db.delete(auditLog);
  await db.delete(loginAttempts);
  await db.delete(users);
  owner = await addUser('boss', 'owner');
  staff = await addUser('meera', 'front_desk');
});

async function addUser(username: string, role: Role): Promise<Actor> {
  const [{ id }] = await db
    .insert(users)
    .values({ username, fullName: username, role, passwordHash })
    .returning({ id: users.id });
  return { id, role, name: username };
}
async function getUser(id: number) {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  return user;
}
const signInAs = (user: Actor) =>
  createSession(db, user.id, { ip: 'local', userAgent: 'test' });
const sessionCount = (user: Actor) => db.$count(sessions, eq(sessions.userId, user.id));
const actions = async () =>
  (await db.select().from(auditLog)).map((row) => [row.userId, row.action, row.entityId]);

const newUser = {
  username: 'Ravi.K',
  fullName: ' Ravi Kumar ',
  role: 'pharmacy',
  password: 'temporary pass',
} as const;

test('the owner adds staff, who must change the password', async () => {
  const id = await createUser(db, owner, newUser);
  expect(await getUser(id)).toMatchObject({
    username: 'ravi.k',
    fullName: 'Ravi Kumar',
    role: 'pharmacy',
    mustChangePassword: true,
    isActive: true,
  });
  expect(await actions()).toEqual([[owner.id, 'user.create', id]]);
  expect(await db.select().from(auditLog)).toMatchObject([
    { detail: { role: 'pharmacy' } },
  ]);
});

test('passwords are stored as salted scrypt', async () => {
  const other = await hashPassword(PASSWORD);
  expect(other).toMatch(/^scrypt\$32768\$8\$3\$[\w+/=]{24}\$[\w+/=]{44}$/);
  expect(other).not.toBe(passwordHash);
});

test.each([
  ['username', { username: 'ab' }, 'Username must be'],
  ['username', { username: 'ravi kumar' }, 'Username must be'],
  ['username', { username: 'MEERA' }, 'already taken'],
  ['fullName', { fullName: '  ' }, 'Enter the full name.'],
  ['password', { password: 'short' }, '10 to 128'],
  ['password', { password: 'x'.repeat(129) }, '10 to 128'],
  ['password', { password: 'my-RAVI.K-pass' }, 'must not contain the username'],
])('refuses a bad %s: %o', async (field, change, message) => {
  await expect(createUser(db, owner, { ...newUser, ...change })).rejects.toMatchObject({
    field,
    message: expect.stringContaining(message),
  });
  expect(await db.$count(users)).toBe(2);
});

test('only the owner manages staff', async () => {
  const userId = owner.id;
  const attempts = [
    createUser(db, staff, newUser),
    resetPassword(db, staff, { userId, password: 'temporary pass' }),
    setActive(db, staff, { userId, isActive: false }),
    setRole(db, staff, { userId: staff.id, role: 'owner' }),
    listUsers(db, staff),
  ];
  for (const attempt of attempts) await expect(attempt).rejects.toThrow(ForbiddenError);
});

test('the staff list has no password hashes', async () => {
  const list = await listUsers(db, owner);
  expect(list.map((user) => user.username)).toEqual(['boss', 'meera']);
  expect(JSON.stringify(list)).not.toContain('scrypt');
});

test('deactivating a user ends their sessions, and only theirs', async () => {
  await signInAs(staff);
  await signInAs(owner);
  await setActive(db, owner, { userId: staff.id, isActive: false });
  expect((await getUser(staff.id)).isActive).toBe(false);
  expect(await sessionCount(staff)).toBe(0);
  expect(await sessionCount(owner)).toBe(1);
  await setActive(db, owner, { userId: staff.id, isActive: true });
  expect((await getUser(staff.id)).isActive).toBe(true);
  expect(await actions()).toEqual([
    [owner.id, 'user.deactivate', staff.id],
    [owner.id, 'user.activate', staff.id],
  ]);
});

test('a reset sets a temporary password and ends the sessions', async () => {
  await signInAs(staff);
  await db.update(users).set({ mustChangePassword: false }).where(eq(users.id, staff.id));
  await resetPassword(db, owner, { userId: staff.id, password: 'temporary pass' });
  const user = await getUser(staff.id);
  expect(user.mustChangePassword).toBe(true);
  expect(await verifyPassword('temporary pass', user.passwordHash)).toBe(true);
  expect(await sessionCount(staff)).toBe(0);
  expect(await actions()).toEqual([[owner.id, 'user.reset_password', staff.id]]);
});

const changePassword = (currentPassword: string, newPassword: string) =>
  changeOwnPassword(db, staff, { currentPassword, newPassword }, CLIENT);

test('changing your own password needs the current one and ends every other session', async () => {
  await signInAs(staff);
  const newPassword = 'a better secret';
  await expect(changePassword('wrong', newPassword)).rejects.toMatchObject({
    field: 'currentPassword',
  });
  const [old] = await db.select().from(sessions).where(eq(sessions.userId, staff.id));

  await changePassword(PASSWORD, newPassword);
  const user = await getUser(staff.id);
  expect(user.mustChangePassword).toBe(false);
  expect(await verifyPassword(newPassword, user.passwordHash)).toBe(true);
  const now = await db.select().from(sessions).where(eq(sessions.userId, staff.id));
  expect(now).toHaveLength(1);
  expect(now[0]!.id).not.toBe(old!.id);
  expect(await actions()).toEqual([[staff.id, 'user.change_password', staff.id]]);
});

test('the current password cannot be guessed at a computer left signed in', async () => {
  for (let i = 0; i < 5; i++) {
    await expect(changePassword('wrong', 'a better secret')).rejects.toMatchObject({
      field: 'currentPassword',
    });
  }
  await expect(changePassword(PASSWORD, 'a better secret')).rejects.toThrow(
    'Too many wrong tries.'
  );
});

test('guesses at once in the change form get no more than five tries', async () => {
  const guesses = Array.from({ length: 9 }, () =>
    changePassword('wrong', 'new secret 1')
  );
  const results = await Promise.allSettled(guesses);
  const messages = results.map((r) => r.status === 'rejected' && r.reason.message);
  const wrong = messages.filter((m) => m === 'The current password is wrong.');
  expect(wrong).toHaveLength(5);
});

test('a reset by the owner ends the lock of the change form too', async () => {
  for (let i = 0; i < 5; i++) {
    await expect(changePassword('wrong', 'a better secret')).rejects.toThrow();
  }
  await resetPassword(db, owner, { userId: staff.id, password: 'temporary pass' });
  await expect(changePassword('temporary pass', 'a better secret')).resolves.toBeTruthy();
});

test('strangers failing at sign-in cannot stop someone changing their password', async () => {
  const stranger = { username: 'meera', password: 'nope', ip: '6.6.6.6', userAgent: '' };
  for (let i = 0; i < 5; i++) await expect(signIn(db, stranger)).rejects.toThrow();
  await expect(signIn(db, stranger)).rejects.toThrow('Too many wrong tries.');
  await expect(changePassword(PASSWORD, 'a better secret')).resolves.toBeTruthy();
});

test.each([PASSWORD, `${PASSWORD} `, 'short', 'short     ', 'meera meera'])(
  'the new password %j is refused',
  async (newPassword) => {
    await expect(changePassword(PASSWORD, newPassword)).rejects.toMatchObject({
      field: 'newPassword',
    });
  }
);

test('the last active owner cannot be deactivated or demoted', async () => {
  const inactive = await addUser('oldboss', 'owner');
  await setActive(db, owner, { userId: inactive.id, isActive: false });
  const userId = owner.id;
  await expect(setActive(db, owner, { userId, isActive: false })).rejects.toThrow(
    ConflictError
  );
  await expect(setRole(db, owner, { userId, role: 'lab' })).rejects.toThrow(
    ConflictError
  );
  await setRole(db, owner, { userId, role: 'owner' });

  await setRole(db, owner, { userId: staff.id, role: 'owner' });
  await setRole(db, owner, { userId, role: 'lab' });
  expect((await getUser(userId)).role).toBe('lab');
});

test('two owners demoted at the same moment leave one owner', async () => {
  for (let round = 0; round < 10; round++) {
    const a = await addUser(`owner-a${round}`, 'owner');
    const b = await addUser(`owner-b${round}`, 'owner');
    const others = and(eq(users.role, 'owner'), eq(users.isActive, true));
    await db.update(users).set({ role: 'lab' }).where(others);
    await db.update(users).set({ role: 'owner' }).where(eq(users.id, a.id));
    await db.update(users).set({ role: 'owner' }).where(eq(users.id, b.id));
    const results = await Promise.allSettled([
      setRole(db, a, { userId: a.id, role: 'lab' }),
      setActive(db, b, { userId: b.id, isActive: false }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await db.$count(users, others)).toBe(1);
  }
});

test('an unknown staff member is reported', async () => {
  const userId = 999_999;
  await expect(setActive(db, owner, { userId, isActive: false })).rejects.toThrow(
    NotFoundError
  );
  await expect(
    resetPassword(db, owner, { userId, password: 'temporary pass' })
  ).rejects.toThrow(NotFoundError);
});

test('user:create works on a new database and refuses a weak password', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'clinic-user-'));
  const run = (password: string, ...extra: string[]) =>
    spawnSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/create-user.ts'].concat(
        ['--username', 'first', '--name', 'First Owner', '--role', 'owner'],
        extra
      ),
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'development',
          PGLITE_DIR: path.join(dir, 'db'),
          NEW_USER_PASSWORD: password,
        },
      }
    );
  try {
    const weak = run('short');
    expect(weak.stderr).toContain('10 to 128');
    expect(weak.status).toBe(1);
    const good = run('long enough pass', '--no-force-change');
    expect(good.stderr).toBe('');
    expect(good.stdout).toContain('first');
    expect(good.status).toBe(0);
    expect(run('long enough pass').stderr).toContain('already taken');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 60_000);
