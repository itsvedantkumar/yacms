import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { signIn } from '@/auth/login';
import type { Db } from '@/db/client';
import { auditLog, loginAttempts, sessions, users } from '@/db/schema';
import { insertUser, resetPassword } from '@/services/users';
import { createTestDb, type TestDb } from '../helpers/db';

const PASSWORD = 'correct horse 1';
const WRONG = 'Wrong username or password.';
const LOCKED =
  'Too many wrong tries. Wait 15 minutes, or ask the owner to reset your password.';

let testDb: TestDb;
let db: Db;
let userNo = 0;
let username: string;
let userId: number;
let ip: string;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
});
afterAll(() => testDb.close());

beforeEach(async () => {
  userNo += 1;
  username = `staff${userNo}`;
  ip = `10.0.0.${userNo}`;
  const input = { username, fullName: 'Staff', role: 'lab', password: PASSWORD } as const;
  userId = await insertUser(db, null, input);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const login = (password = PASSWORD, name = username, from = ip) =>
  signIn(db, { username: name, password, ip: from, userAgent: 'test' });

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
