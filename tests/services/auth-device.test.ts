import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { signOut } from '@/app/(auth)/actions';
import { login } from '@/app/(auth)/login/actions';
import { hashDevice } from '@/auth/device';
import type { Db } from '@/db/client';
import { loginAttempts } from '@/db/schema';
import { insertUser } from '@/services/users';
import { createTestDb, type TestDb } from '../helpers/db';

const request = vi.hoisted(() => ({
  db: undefined as unknown,
  headers: new Headers(),
  jar: new Map<string, string>(),
  set: vi.fn(),
}));
vi.mock('@/db/client', () => ({ getDb: async () => request.db }));
vi.mock('next/headers', () => ({
  headers: async () => request.headers,
  cookies: async () => ({
    get: (name: string) => {
      const value = request.jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: request.set,
  }),
}));

const PASSWORD = 'correct horse 1';
let testDb: TestDb;
let db: Db;
let userNo = 0;
let username: string;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  request.db = db;
});
afterAll(() => testDb.close());

beforeEach(async () => {
  userNo += 1;
  username = `staff${userNo}`;
  request.jar.clear();
  request.headers = new Headers({ 'x-real-ip': 'clinic' });
  request.set.mockReset();
  request.set.mockImplementation((name: string, value: string) =>
    request.jar.set(name, value)
  );
  await insertUser(db, null, {
    ...{ username, fullName: 'Staff', role: 'lab', password: PASSWORD },
    mustChangePassword: false,
  });
});
afterEach(() => vi.unstubAllEnvs());

/** What the login form sends. The address it leads to, or the message it shows. */
async function send(password = PASSWORD): Promise<string> {
  const form = new FormData();
  form.set('username', username);
  form.set('password', password);
  try {
    return (await login({ ok: false }, form)).message!;
  } catch (error) {
    return String((error as { digest?: string }).digest).split(';')[2]!;
  }
}
const device = () => request.jar.get('clinic_device');

test('the browser keeps its name when someone signs out and in again', async () => {
  expect(await send()).toBe('/');
  const first = device();
  expect(first).toMatch(/^[\w-]{43}$/);
  await expect(signOut({ ok: false }, {})).rejects.toThrow('NEXT_REDIRECT');
  expect(request.jar.get('clinic_session')).toBe('');
  expect(device()).toBe(first);

  expect(await send()).toBe('/');
  expect(device()).toBe(first);
  const rows = await db
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.username, username));
  expect(rows.map((row) => row.deviceHash)).toEqual([
    hashDevice(first!),
    hashDevice(first!),
  ]);
});

test('a known browser signs in on mobile data while strangers guess', async () => {
  expect(await send()).toBe('/');
  const known = device()!;
  request.jar.clear();
  request.headers = new Headers({ 'x-real-ip': 'far away' });
  for (let i = 0; i < 5; i++) expect(await send('nope')).toMatch(/^Wrong/);
  expect(await send()).toMatch(/^Too many wrong tries/);

  request.headers = new Headers({ 'x-real-ip': 'mobile data' });
  request.jar.set('clinic_device', known);
  expect(await send()).toBe('/');
});

test('a wrong password gives the browser no name', async () => {
  expect(await send('nope')).toMatch(/^Wrong/);
  expect(request.set).not.toHaveBeenCalled();
});

test.each(['x', 'a'.repeat(5000), `${'a'.repeat(42)}!`])(
  'a cookie that no server of ours made is replaced (%#)',
  async (madeUp) => {
    request.jar.set('clinic_device', madeUp);
    expect(await send()).toBe('/');
    expect(device()).toMatch(/^[\w-]{43}$/);
  }
);

test.each([
  { url: 'http://localhost:3000', name: 'clinic_device', secure: false },
  { url: 'https://clinic.example', name: '__Host-clinic_device', secure: true },
])('cookie for $url', async ({ url, name, secure }) => {
  vi.stubEnv('APP_URL', url);
  expect(await send()).toBe('/');
  expect(request.set).toHaveBeenLastCalledWith(name, expect.any(String), {
    ...{ httpOnly: true, sameSite: 'lax', path: '/', secure },
    maxAge: 180 * 24 * 60 * 60,
  });
});
