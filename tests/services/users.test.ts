import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import { signIn, startAttempt } from '@/auth/login';
import { hashPassword, verifyPassword } from '@/auth/password';
import type { Actor, Role } from '@/auth/permissions';
import { createSession } from '@/auth/session';
import type { Db } from '@/db/client';
import * as schema from '@/db/schema';
import { auditLog, loginAttempts, sessions, users } from '@/db/schema';
import { ConflictError, ForbiddenError, NotFoundError } from '@/domain/errors';
import {
  changeOwnPassword,
  createUser,
  listUsers,
  renameUser,
  resetPassword,
  setActive,
  setRole,
  setUserDoctor,
} from '@/services/users';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeDoctor } from '../helpers/fixtures';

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
afterEach(() => vi.unstubAllEnvs());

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

describe('a login for a doctor', () => {
  const NO_DOCTOR = {
    field: 'doctorId',
    message: 'Choose which doctor this login is for.',
  };
  const TAKEN = { field: 'doctorId', message: 'This doctor already has a login.' };
  const login = { ...newUser, role: 'doctor' } as const;

  test('is linked to that doctor, in the list and in the log', async () => {
    const { id: doctorId } = await makeDoctor(db);
    const id = await createUser(db, owner, { ...login, doctorId });
    expect(await getUser(id)).toMatchObject({ role: 'doctor', doctorId });
    const listed = (await listUsers(db, owner)).map((user) => [user.id, user.doctorId]);
    expect(new Map(listed as [number, number][]).get(id)).toBe(doctorId);
    expect(await db.select().from(auditLog)).toMatchObject([
      { action: 'user.create', detail: { role: 'doctor', doctorId } },
    ]);
  });

  test('needs a doctor who is on the list', async () => {
    const { id: removed } = await makeDoctor(db, { isActive: false });
    for (const doctorId of [undefined, null, removed, 999_999]) {
      await expect(createUser(db, owner, { ...login, doctorId })).rejects.toMatchObject(
        NO_DOCTOR
      );
      await expect(
        setRole(db, owner, { userId: staff.id, role: 'doctor', doctorId })
      ).rejects.toMatchObject(NO_DOCTOR);
    }
    expect(await db.$count(users)).toBe(2);
    expect(await getUser(staff.id)).toMatchObject({ role: 'front_desk', doctorId: null });
  });

  test('is the only one of that doctor', async () => {
    const { id: doctorId } = await makeDoctor(db);
    const id = await createUser(db, owner, { ...login, doctorId });
    const second = { ...login, username: 'second', doctorId };
    await expect(createUser(db, owner, second)).rejects.toMatchObject(TAKEN);
    for (const role of ['doctor', 'owner'] as const) {
      await expect(
        setRole(db, owner, { userId: staff.id, role, doctorId })
      ).rejects.toMatchObject(TAKEN);
    }
    await setRole(db, owner, { userId: id, role: 'doctor', doctorId });
    expect(await db.$count(users, eq(users.doctorId, doctorId))).toBe(1);
  });

  test.each(['front_desk', 'pharmacy', 'lab'] as const)(
    'loses the doctor when it becomes one for the %s',
    async (role) => {
      const { id: doctorId } = await makeDoctor(db);
      const userId = await createUser(db, owner, { ...login, doctorId });
      await setRole(db, owner, { userId, role, doctorId });
      expect(await getUser(userId)).toMatchObject({ role, doctorId: null });
      const other = { ...newUser, username: 'other', role, doctorId };
      const otherId = await createUser(db, owner, other);
      expect(await getUser(otherId)).toMatchObject({ role, doctorId: null });
    }
  );

  test('an owner may have a doctor, and keeps it', async () => {
    const { id: doctorId } = await makeDoctor(db);
    const userId = await createUser(db, owner, { ...login, doctorId });
    await setRole(db, owner, { userId, role: 'owner' });
    expect(await getUser(userId)).toMatchObject({ role: 'owner', doctorId });
    await setRole(db, owner, { userId, role: 'owner', doctorId: null });
    expect(await getUser(userId)).toMatchObject({ role: 'owner', doctorId: null });
    const { id: removed } = await makeDoctor(db, { isActive: false });
    await expect(
      setRole(db, owner, { userId, role: 'owner', doctorId: removed })
    ).rejects.toMatchObject(NO_DOCTOR);
    expect(await getUser(owner.id)).toMatchObject({ doctorId: null });
  });

  test('can be moved to another doctor, but not to nobody', async () => {
    const { id: first } = await makeDoctor(db);
    const { id: second } = await makeDoctor(db);
    const { id: removed } = await makeDoctor(db, { isActive: false });
    const userId = await createUser(db, owner, { ...login, doctorId: first });
    await setUserDoctor(db, owner, { userId, doctorId: second });
    for (const doctorId of [null, removed, 999_999]) {
      await expect(setUserDoctor(db, owner, { userId, doctorId })).rejects.toMatchObject(
        NO_DOCTOR
      );
    }
    expect(await getUser(userId)).toMatchObject({ role: 'doctor', doctorId: second });
  });

  test('an owner is given a doctor and then nobody, and both are logged', async () => {
    const { id: doctorId } = await makeDoctor(db);
    const userId = owner.id;
    await setUserDoctor(db, owner, { userId, doctorId });
    expect(await getUser(userId)).toMatchObject({ role: 'owner', doctorId });
    await setUserDoctor(db, owner, { userId, doctorId: null });
    expect(await getUser(userId)).toMatchObject({ role: 'owner', doctorId: null });
    const entry = { userId, action: 'user.set_doctor', entity: 'user', entityId: userId };
    expect(await db.select().from(auditLog).orderBy(auditLog.id)).toMatchObject([
      { ...entry, detail: { doctorId } },
      { ...entry, detail: { doctorId: null } },
    ]);
  });

  test('a doctor who has a login is not given to a second one', async () => {
    const { id: doctorId } = await makeDoctor(db);
    await createUser(db, owner, { ...login, doctorId });
    await expect(
      setUserDoctor(db, owner, { userId: owner.id, doctorId })
    ).rejects.toMatchObject(TAKEN);
    expect(await getUser(owner.id)).toMatchObject({ doctorId: null });
  });

  test('frees the doctor when its access is removed', async () => {
    const { id: doctorId } = await makeDoctor(db);
    const { id: otherDoctorId } = await makeDoctor(db);
    const first = await createUser(db, owner, { ...login, doctorId });
    await setActive(db, owner, { userId: first, isActive: false });
    expect(await getUser(first)).toMatchObject({ isActive: false, doctorId: null });
    const second = await createUser(db, owner, {
      ...{ ...login, username: 'second', doctorId },
    });

    // Back it has no doctor, until the owner chooses a free one.
    await setActive(db, owner, { userId: first, isActive: true });
    expect(await getUser(first)).toMatchObject({
      ...{ isActive: true, role: 'doctor', doctorId: null },
    });
    await expect(
      setUserDoctor(db, owner, { userId: first, doctorId })
    ).rejects.toMatchObject(TAKEN);
    await setUserDoctor(db, owner, { userId: first, doctorId: otherDoctorId });
    expect(await getUser(first)).toMatchObject({ doctorId: otherDoctorId });
    expect(await getUser(second)).toMatchObject({ doctorId });
  });

  test('without access gets no doctor and no other role from a page left open', async () => {
    const { id: doctorId } = await makeDoctor(db);
    const userId = await createUser(db, owner, { ...login, doctorId });
    await setActive(db, owner, { userId, isActive: false });
    const refused = { name: 'ConflictError' };
    await expect(setUserDoctor(db, owner, { userId, doctorId })).rejects.toMatchObject(
      refused
    );
    await expect(
      setRole(db, owner, { userId, role: 'doctor', doctorId })
    ).rejects.toMatchObject(refused);
    await expect(
      setRole(db, owner, { userId, role: 'front_desk' })
    ).rejects.toMatchObject(refused);
    expect(await getUser(userId)).toMatchObject({
      ...{ isActive: false, role: 'doctor', doctorId: null },
    });
  });

  test.each(['front_desk', 'pharmacy', 'lab'] as const)(
    'one for the %s signs for no doctor',
    async (role) => {
      const { id: userId } = await addUser('desk', role);
      const { id: doctorId } = await makeDoctor(db);
      await expect(setUserDoctor(db, owner, { userId, doctorId })).rejects.toMatchObject({
        field: 'doctorId',
        message: 'Only a doctor or an owner can sign for a doctor.',
      });
      expect(await getUser(userId)).toMatchObject({ role, doctorId: null });
      expect(await actions()).toEqual([]);
    }
  );
});

test('the owner corrects the name of a login', async () => {
  await renameUser(db, owner, { userId: staff.id, fullName: '  Meera Rao ' });
  expect(await getUser(staff.id)).toMatchObject({
    ...{ fullName: 'Meera Rao', username: 'meera', role: 'front_desk' },
  });
  // The log keeps no names.
  expect(await db.select().from(auditLog)).toMatchObject([
    {
      ...{ userId: owner.id, action: 'user.rename', entity: 'user' },
      ...{ entityId: staff.id, detail: {} },
    },
  ]);
  const longest = 'x'.repeat(100);
  await renameUser(db, owner, { userId: staff.id, fullName: longest });
  expect(await getUser(staff.id)).toMatchObject({ fullName: longest });
});

test.each([
  ['  ', 'Enter the full name.'],
  ['x'.repeat(101), 'Use at most 100 characters.'],
])('the name %j is refused', async (fullName, message) => {
  await expect(
    renameUser(db, owner, { userId: staff.id, fullName })
  ).rejects.toMatchObject({ field: 'fullName', message });
  expect(await getUser(staff.id)).toMatchObject({ fullName: 'meera' });
  expect(await actions()).toEqual([]);
});

test('in the public demo no login gets another name or doctor', async () => {
  const { id: doctorId } = await makeDoctor(db);
  vi.stubEnv('DEMO_PUBLIC', '1');
  const userId = owner.id;
  for (const attempt of [
    renameUser(db, owner, { userId, fullName: 'Rude' }),
    setUserDoctor(db, owner, { userId, doctorId }),
  ]) {
    await expect(attempt).rejects.toThrow('This is switched off in the public demo.');
  }
  expect(await getUser(userId)).toMatchObject({ fullName: 'boss', doctorId: null });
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
    renameUser(db, staff, { userId: staff.id, fullName: 'Boss' }),
    setUserDoctor(db, staff, { userId, doctorId: null }),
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

test('a reset by the owner ends the lock of signing too', async () => {
  const sign = (username: string) => startAttempt(db, `sign:${username}`, CLIENT.ip);
  for (let i = 0; i < 5; i++) {
    await sign('meera');
    await sign('boss');
  }
  await resetPassword(db, owner, { userId: staff.id, password: 'temporary pass' });
  await expect(sign('meera')).resolves.toBeGreaterThan(0);
  await expect(sign('boss')).rejects.toThrow('Too many wrong tries.');
});

test('strangers failing at sign-in cannot stop someone changing their password', async () => {
  const stranger = { username: 'meera', password: 'nope', ip: '6.6.6.6', userAgent: '' };
  for (let i = 0; i < 5; i++) await expect(signIn(db, stranger)).rejects.toThrow();
  await expect(signIn(db, stranger)).rejects.toThrow('Too many wrong tries.');
  await expect(changePassword(PASSWORD, 'a better secret')).resolves.toBeTruthy();
});

test('failed sign-ins at the same address, as on the Wi-Fi of a clinic, cannot either', async () => {
  for (let i = 0; i < 30; i++) await startAttempt(db, `made-up-${i}`, CLIENT.ip);
  await expect(startAttempt(db, 'one-more', CLIENT.ip)).rejects.toThrow(
    'Too many wrong tries.'
  );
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
  await expect(renameUser(db, owner, { userId, fullName: 'Nobody' })).rejects.toThrow(
    NotFoundError
  );
  await expect(setUserDoctor(db, owner, { userId, doctorId: null })).rejects.toThrow(
    NotFoundError
  );
});

test('user:create works on a new database and refuses what the service refuses', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'clinic-user-'));
  let address = '';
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
          APP_URL: address,
        },
      }
    );
  try {
    const weak = run('short');
    expect(weak.stderr).toContain('10 to 128');
    expect(weak.status).toBe(1);
    const good = run('long enough pass', '--no-force-change');
    expect(good.stderr).toBe('');
    expect(good.stdout).toContain('first can sign in as owner');
    // The site is somewhere else than the computer this runs on.
    expect(good.stdout).toContain('the address of your site with /login at its end');
    expect(good.stdout).not.toContain('localhost');
    expect(good.status).toBe(0);
    expect(run('long enough pass').stderr).toContain('already taken');

    const client = await PGlite.create(path.join(dir, 'db'));
    const { id: doctorId } = await makeDoctor(drizzle({ client, schema }));
    await client.close();
    const asDoctor = ['--username', 'dr.new', '--role', 'doctor'];
    const unlinked = run('long enough pass', ...asDoctor);
    expect(unlinked.stderr).toContain('Choose which doctor this login is for.');
    expect(unlinked.status).toBe(1);
    const typo = run('long enough pass', ...asDoctor, '--doctor-id', `${doctorId}x`);
    expect(typo.stderr).toContain('Usage:');
    expect(typo.status).toBe(1);
    address = 'clinic.example/';
    const linked = run('long enough pass', ...asDoctor, '--doctor-id', `${doctorId}`);
    expect(linked.stderr).toBe('');
    expect(linked.stdout).toContain(
      'dr.new can sign in as doctor at https://clinic.example/login'
    );
    expect(linked.status).toBe(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 90_000);
