import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { signIn } from '@/auth/login';
import { hashPassword } from '@/auth/password';
import type { Db } from '@/db/client';
import { auditLog, loginAttempts, sessions, users } from '@/db/schema';
import { insertUser, resetPassword, setActive } from '@/services/users';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeUser } from '../helpers/fixtures';

const PASSWORD = 'correct horse 1';
const WRONG = 'Wrong username or password.';
const LOCKED =
  'Too many wrong tries. Wait 15 minutes, or ask the owner to reset your password.';

let testDb: TestDb;
let db: Db;
let passwordHash: string;
let userNo = 0;
let username: string;
let userId: number;
let ip: string;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  passwordHash = await hashPassword(PASSWORD);
});
afterAll(() => testDb.close());

beforeEach(async () => {
  userNo += 1;
  username = `staff${userNo}`;
  ip = `10.0.0.${userNo}`;
  const user = { username, fullName: 'Staff', role: 'lab', passwordHash } as const;
  ({ id: userId } = await makeUser(db, { ...user, mustChangePassword: true }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const login = (password = PASSWORD, name = username, from = ip) =>
  signIn(db, { username: name, password, ip: from, userAgent: 'test' });

/** The same from a browser that sends this device cookie. */
const loginWith = (device: string, from: string, password = PASSWORD, name = username) =>
  signIn(db, { username: name, password, device, ip: from, userAgent: 'test' });

async function failTimes(count: number, name = username) {
  for (let i = 0; i < count; i++)
    await expect(login('nope', name)).rejects.toThrow(WRONG);
}

const seedFailures = (count: number, minutesAgo: number) =>
  db.insert(loginAttempts).values(
    Array.from({ length: count }, (_, i) => ({
      username: `someone${i}`,
      ip,
      succeeded: false,
      createdAt: new Date(Date.now() - minutesAgo * 60_000),
    }))
  );

test('a right password makes a session, stamps the login and is audited', async () => {
  const token = await login();
  const id = crypto.createHash('sha256').update(token).digest('hex');
  const [session] = await db.select().from(sessions).where(eq(sessions.id, id));
  expect(session).toMatchObject({ userId, ip, userAgent: 'test' });

  const [user] = await db.select().from(users).where(eq(users.id, userId));
  expect(user.lastLoginAt).not.toBeNull();
  const audit = await db.select().from(auditLog).where(eq(auditLog.userId, userId));
  expect(audit.map((row) => row.action)).toEqual(['login']);
});

test('the username may be typed with capitals and spaces around it', async () => {
  await expect(login(PASSWORD, ` ${username.toUpperCase()} `)).resolves.toBeTruthy();
});

test('spaces around the password do not count, those inside do', async () => {
  await expect(login(`  ${PASSWORD} \n`)).resolves.toBeTruthy();
  await expect(login(PASSWORD.replaceAll(' ', ''))).rejects.toThrow(WRONG);

  const owner = { id: userId, role: 'owner', name: 'Owner' } as const;
  await resetPassword(db, owner, { userId, password: ' new horse 22 ' });
  await expect(login('new horse 22')).resolves.toBeTruthy();
});

test('unknown user, wrong password, inactive user and bad username look the same', async () => {
  const scrypt = vi.spyOn(crypto, 'scrypt');
  await expect(login('nope', 'nobody')).rejects.toThrow(WRONG);
  expect(scrypt).toHaveBeenCalledTimes(1);
  await expect(login('nope')).rejects.toThrow(WRONG);
  await expect(login('nope', 'x\0; drop table')).rejects.toThrow(WRONG);
  await db.update(users).set({ isActive: false }).where(eq(users.id, userId));
  await expect(login()).rejects.toThrow(WRONG);
});

test('a failed login is audited without the typed name', async () => {
  await failTimes(1);
  const failed = and(eq(auditLog.action, 'login.failed'), eq(auditLog.entityId, userId));
  const [row] = await db.select().from(auditLog).where(failed);
  expect(row).toMatchObject({ userId: null, entity: 'user', detail: {} });
});

test('after five wrong passwords even the right one is refused, without hashing', async () => {
  await failTimes(5);
  const scrypt = vi.spyOn(crypto, 'scrypt');
  await expect(login()).rejects.toThrow(LOCKED);
  await expect(login(PASSWORD, username, 'elsewhere')).rejects.toThrow(LOCKED);
  expect(scrypt).not.toHaveBeenCalled();
});

test('strangers cannot lock staff out where they signed in lately', async () => {
  await login(PASSWORD, username, 'clinic');
  await failTimes(5);
  await expect(login(PASSWORD, username, 'new place')).rejects.toThrow(LOCKED);
  await expect(login(PASSWORD, username, 'clinic')).resolves.toBeTruthy();

  // The clinic's own wrong tries still count there.
  for (let i = 0; i < 5; i++) {
    await expect(login('nope', username, 'clinic')).rejects.toThrow(WRONG);
  }
  await expect(login(PASSWORD, username, 'clinic')).rejects.toThrow(LOCKED);
});

test('an address is forgotten 30 days after the last sign-in there', async () => {
  await login(PASSWORD, username, 'clinic');
  const later = Date.now() + 31 * 24 * 60 * 60_000;
  vi.useFakeTimers({ toFake: ['Date'], now: later });
  await failTimes(5);
  await expect(login(PASSWORD, username, 'clinic')).rejects.toThrow(LOCKED);
});

test('a right password at one login does not make its address known for another', async () => {
  await login(PASSWORD, username, 'clinic');
  const other = `other${userNo}`;
  const input = { username: other, fullName: 'Other', role: 'lab' } as const;
  await insertUser(db, null, { ...input, password: PASSWORD });
  await failTimes(5, other);
  await expect(login(PASSWORD, other, 'clinic')).rejects.toThrow(LOCKED);
});

test('strangers cannot lock staff out in a browser they have used, wherever it is', async () => {
  await loginWith('phone', 'clinic');
  await failTimes(5);
  for (const device of ['made up', '']) {
    await expect(loginWith(device, 'mobile data')).rejects.toThrow(LOCKED);
  }
  await expect(login(PASSWORD, username, 'mobile data')).rejects.toThrow(LOCKED);
  await expect(loginWith('phone', 'mobile data')).resolves.toBeTruthy();
});

test('a wrong password does not make a browser known', async () => {
  await expect(loginWith('stranger', 'far away', 'nope')).rejects.toThrow(WRONG);
  await failTimes(4);
  await expect(loginWith('stranger', 'far away')).rejects.toThrow(LOCKED);
});

test('30 failures at a shared address do not stop a browser staff have used', async () => {
  await loginWith('tablet', 'clinic');
  await seedFailures(30, 1);
  await expect(login()).rejects.toThrow(LOCKED);
  await expect(loginWith('tablet', ip)).resolves.toBeTruthy();
});

test('a stolen device cookie gives five tries in 15 minutes, from all addresses', async () => {
  await loginWith('phone', 'clinic');
  for (let i = 0; i < 5; i++) {
    await expect(loginWith('phone', `far away ${i}`, 'nope')).rejects.toThrow(WRONG);
  }
  await expect(loginWith('phone', 'far away 5')).rejects.toThrow(LOCKED);

  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 14 * 60_000 });
  await expect(loginWith('phone', 'elsewhere')).rejects.toThrow(LOCKED);
  vi.setSystemTime(Date.now() + 2 * 60_000);
  await expect(loginWith('phone', 'elsewhere')).resolves.toBeTruthy();
});

// The computer at the front desk has one cookie for all who sign in there.
test('a stolen device cookie does not lock staff out where they work', async () => {
  await loginWith('shared computer', 'clinic');
  for (let i = 0; i < 5; i++) {
    await expect(loginWith('shared computer', 'far away', 'nope')).rejects.toThrow(WRONG);
  }
  await expect(loginWith('shared computer', 'far away')).rejects.toThrow(LOCKED);
  await expect(loginWith('shared computer', 'clinic')).resolves.toBeTruthy();
});

// Several connections at once: shows a race only with TEST_DATABASE_URL.
test('guesses at the same time with a stolen device cookie get five tries', async () => {
  await loginWith('phone', 'clinic');
  await failTimes(5);
  const scrypt = vi.spyOn(crypto, 'scrypt');
  const results = await Promise.allSettled(
    Array.from({ length: 12 }, (_, i) => loginWith('phone', `far away ${i}`, 'nope'))
  );
  const messages = results.map((r) => r.status === 'rejected' && r.reason.message);
  expect(messages.filter((m) => m === WRONG)).toHaveLength(5);
  expect(messages.filter((m) => m === LOCKED)).toHaveLength(7);
  expect(scrypt).toHaveBeenCalledTimes(5);
});

test('a browser known for one login is a stranger to another', async () => {
  await loginWith('front desk', 'clinic');
  const other = `other${userNo}`;
  const input = { username: other, fullName: 'Other', role: 'lab' } as const;
  await insertUser(db, null, { ...input, password: PASSWORD });
  await failTimes(5, other);
  const asOther = loginWith('front desk', 'clinic', PASSWORD, other);
  await expect(asOther).rejects.toThrow(LOCKED);
});

test('a browser is forgotten 180 days after the last sign-in there', async () => {
  const day = 24 * 60 * 60_000;
  const start = Date.now();
  await loginWith('phone', 'clinic');
  vi.useFakeTimers({ toFake: ['Date'], now: start + 179 * day });
  // Another login cleans up, and must leave what still counts.
  const other = { username: `other${userNo}`, fullName: 'Other', role: 'lab' } as const;
  await insertUser(db, null, { ...other, password: PASSWORD });
  await login(PASSWORD, other.username);
  await failTimes(5);
  await expect(loginWith('phone', 'elsewhere')).resolves.toBeTruthy();

  vi.setSystemTime(start + (179 + 181) * day);
  await failTimes(5);
  await expect(loginWith('phone', 'elsewhere')).rejects.toThrow(LOCKED);
});

test('a reset, or being deactivated, makes a stranger of every browser', async () => {
  const owner = { id: userId, role: 'owner', name: 'Owner' } as const;
  await loginWith('phone', 'home');
  await resetPassword(db, owner, { userId, password: 'temporary pass' });
  await failTimes(5);
  await expect(loginWith('phone', 'elsewhere', 'temporary pass')).rejects.toThrow(LOCKED);

  await db.delete(loginAttempts).where(eq(loginAttempts.succeeded, false));
  await loginWith('phone', 'home', 'temporary pass');
  const keeper = {
    username: `keeper${userNo}`,
    fullName: 'Keeper',
    role: 'owner',
  } as const;
  await insertUser(db, null, { ...keeper, password: PASSWORD });
  await setActive(db, owner, { userId, isActive: false });
  await setActive(db, owner, { userId, isActive: true });
  await failTimes(5);
  await expect(loginWith('phone', 'elsewhere', 'temporary pass')).rejects.toThrow(LOCKED);
});

test('a sign-in deletes the attempts that no longer count, and only those', async () => {
  await db.delete(loginAttempts);
  await seedFailures(3, 16);
  await seedFailures(2, 14);
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000);
  await db.insert(loginAttempts).values(
    [181, 179].map((days) => ({
      username: `days${days}`,
      ...{ ip, succeeded: true, createdAt: daysAgo(days) },
    }))
  );
  await login();
  const left = await db.select().from(loginAttempts);
  expect(left.map((row) => row.username).sort()).toEqual(
    ['days179', 'someone0', 'someone1', username].sort()
  );
});

test('the device cookie itself is not in the database', async () => {
  await loginWith('phone-secret', 'clinic');
  expect(JSON.stringify(await db.select().from(loginAttempts))).not.toContain('secret');
});

test('an unknown username is locked in the same way', async () => {
  await failTimes(5, `ghost${userNo}`);
  await expect(login('nope', `ghost${userNo}`)).rejects.toThrow(LOCKED);
});

test('the lock ends after 15 minutes', async () => {
  await failTimes(5);
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 14 * 60_000 });
  await expect(login()).rejects.toThrow(LOCKED);
  vi.setSystemTime(Date.now() + 2 * 60_000);
  await expect(login()).resolves.toBeTruthy();
});

test('a reset by the owner ends the lock', async () => {
  await failTimes(5);
  const owner = { id: userId, role: 'owner', name: 'Owner' } as const;
  await resetPassword(db, owner, { userId, password: 'temporary pass' });
  await expect(login('temporary pass')).resolves.toBeTruthy();
});

test('30 failures from one address lock that address only', async () => {
  await seedFailures(29, 1);
  await seedFailures(5, 16);
  await expect(login()).resolves.toBeTruthy();
  await seedFailures(1, 1);
  await expect(login()).rejects.toThrow(LOCKED);
  await expect(login(PASSWORD, username, 'elsewhere')).resolves.toBeTruthy();
});

test('guesses sent at the same time get no more than five tries', async () => {
  const scrypt = vi.spyOn(crypto, 'scrypt');
  const results = await Promise.allSettled(
    Array.from({ length: 12 }, () => login('nope'))
  );
  const messages = results.map((r) => r.status === 'rejected' && r.reason.message);
  expect(messages.filter((m) => m === WRONG)).toHaveLength(5);
  expect(messages.filter((m) => m === LOCKED)).toHaveLength(7);
  expect(scrypt).toHaveBeenCalledTimes(5);
});
