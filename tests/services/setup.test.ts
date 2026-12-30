import { eq } from 'drizzle-orm';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { hashDevice } from '@/auth/device';
import { signIn } from '@/auth/login';
import type { Db } from '@/db/client';
import { auditLog, clinicSettings, loginAttempts, sessions, users } from '@/db/schema';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeUser } from '../helpers/fixtures';

const request = vi.hoisted(() => ({ db: undefined as unknown, setCookie: vi.fn() }));
vi.mock('@/db/client', () => ({ getDb: async () => request.db }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: request.setCookie }),
}));
vi.mock('next/server', () => ({ connection: async () => {} }));

const CODE = 'right-setup-code';
const PASSWORD = 'correct horse 1';
const WRONG = 'That is not the setup code.';
const LOCKED = 'Too many wrong codes. Wait 15 minutes and try again.';
const CLOSED = 'This clinic is already set up. Go to the sign-in page.';
const INPUT = {
  setupCode: CODE,
  clinicName: 'Asha Clinic',
  pharmacyName: 'Asha Medicals',
  uhidPrefix: 'ash',
  fullName: 'Asha Rao',
  username: 'Asha',
  password: PASSWORD,
};
const CLIENT = { ip: '10.0.0.1', userAgent: 'test' };

type Setup = typeof import('@/services/setup');
/** The service as another server has it: what this one remembers is not shared. */
async function newServer(): Promise<Setup> {
  vi.resetModules();
  return import('@/services/setup');
}

let testDb: TestDb;
let db: Db;
let setup: Setup;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  request.db = db;
});
afterAll(() => testDb.close());

beforeEach(async () => {
  await db.execute('truncate users, login_attempts cascade');
  await db.update(clinicSettings).set({ clinicName: 'Test Clinic', uhidPrefix: 'TST' });
  request.setCookie.mockReset();
  vi.stubEnv('SETUP_CODE', CODE);
  setup = await newServer();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const setUp = (input: Partial<typeof INPUT> = {}, ip = CLIENT.ip) =>
  setup.setUpClinic(db, { ...INPUT, ...input }, { ...CLIENT, ip });
const guess = (ip?: string) => setUp({ setupCode: 'a wrong guess' }, ip);

async function failTimes(count: number) {
  for (let i = 0; i < count; i++) {
    await expect(guess(`10.0.1.${i}`)).rejects.toThrow(WRONG);
  }
}

async function expectNothingMade() {
  expect(await db.$count(users)).toBe(0);
  expect(await db.$count(sessions)).toBe(0);
  expect(await db.$count(auditLog)).toBe(0);
  const [settings] = await db.select().from(clinicSettings);
  expect(settings).toMatchObject({ clinicName: 'Test Clinic', uhidPrefix: 'TST' });
}

test('the right code makes the owner, names the clinic and signs in', async () => {
  expect(await setup.isSetUp(db)).toBe(false);
  expect(await setUp({ setupCode: ` ${CODE}\n` })).toBeTruthy();
  expect(await setup.isSetUp(db)).toBe(true);

  const [owner, ...others] = await db.select().from(users);
  expect(others).toEqual([]);
  expect(owner).toMatchObject({
    username: 'asha',
    fullName: 'Asha Rao',
    role: 'owner',
    isActive: true,
    mustChangePassword: false,
  });
  const [settings] = await db.select().from(clinicSettings);
  expect(settings).toMatchObject({
    clinicName: 'Asha Clinic',
    pharmacyName: 'Asha Medicals',
    uhidPrefix: 'ASH',
  });
  const [session] = await db.select().from(sessions);
  expect(session).toMatchObject({ userId: owner!.id, ...CLIENT });

  const audit = await db.select().from(auditLog).where(eq(auditLog.action, 'setup'));
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({
    userId: owner!.id,
    entity: 'user',
    entityId: owner!.id,
    detail: {},
  });
});

test('strangers cannot lock the owner out right after setup', async () => {
  await setup.setUpClinic(db, INPUT, { ...CLIENT, device: 'laptop' });
  const login = (password: string, ip: string, device?: string) =>
    signIn(db, { username: 'asha', password, ip, device, userAgent: 'test' });
  for (let i = 0; i < 5; i++) {
    await expect(login('nope', '6.6.6.6')).rejects.toThrow('Wrong username');
  }
  await expect(login(PASSWORD, 'elsewhere')).rejects.toThrow('Too many wrong tries.');
  await expect(login(PASSWORD, CLIENT.ip)).resolves.toBeTruthy();
  await expect(login(PASSWORD, 'elsewhere', 'laptop')).resolves.toBeTruthy();
});

test('a wrong code gets the same answer whatever else was typed', async () => {
  const failure = (input: Partial<typeof INPUT>) =>
    setUp({ setupCode: 'a wrong guess', ...input }).catch((error) => ({ ...error }));
  const wrong = await failure({});
  expect(wrong).toMatchObject({ name: 'ValidationError', field: 'setupCode' });
  const blank = { clinicName: '', pharmacyName: '', fullName: '', username: '' };
  expect(await failure({ ...blank, uhidPrefix: '1', password: '' })).toEqual(wrong);
  await expect(setUp({ ...blank, setupCode: 'a wrong guess' })).rejects.toThrow(WRONG);
  await expectNothingMade();
  expect(await db.$count(loginAttempts)).toBe(3);
});

test.each([undefined, '', '1234567', '  1234567  '])(
  'with SETUP_CODE %j nobody can set up the clinic',
  async (code) => {
    vi.stubEnv('SETUP_CODE', code);
    expect(setup.hasSetupCode()).toBe(false);
    for (const setupCode of ['', '1234567', code ?? 'undefined']) {
      await expect(setUp({ setupCode })).rejects.toThrow('no setup code yet');
    }
    await expectNothingMade();
  }
);

test.each([
  ...['aaaaaaaa', '00000000', '12345678', '0123456789', '1234567890', '87654321'],
  ...['abcdefgh', 'ABCDEFGH', 'hgfedcba', 'qwertyuiop', 'password', 'Password123'],
])('the easy SETUP_CODE %s does not count', async (code) => {
  vi.stubEnv('SETUP_CODE', code);
  expect(setup.hasSetupCode()).toBe(false);
  await expect(setUp({ setupCode: code })).rejects.toThrow('no setup code yet');
  await expectNothingMade();
});

test.each(['blue-kite-7', '12345687', 'aaaabbbb', 'my password'])(
  'the SETUP_CODE %s counts',
  (code) => {
    vi.stubEnv('SETUP_CODE', code);
    expect(setup.hasSetupCode()).toBe(true);
  }
);

test('an empty code is not a guess', async () => {
  for (let i = 0; i < 6; i++) {
    await expect(setUp({ setupCode: ' ' })).rejects.toThrow('Enter the setup code.');
  }
  expect(await db.$count(loginAttempts)).toBe(0);
});

test('after five wrong codes, from any address, even the right one waits 15 minutes', async () => {
  await failTimes(5);
  await expect(setUp()).rejects.toThrow(LOCKED);
  await expect(setUp({}, 'elsewhere')).rejects.toThrow(LOCKED);
  await expectNothingMade();

  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 14 * 60_000 });
  await expect(setUp()).rejects.toThrow(LOCKED);
  vi.setSystemTime(Date.now() + 2 * 60_000);
  await expect(setUp()).resolves.toBeTruthy();
});

// Several connections at once: shows a race only with TEST_DATABASE_URL.
test('codes guessed at the same time get no more than five tries', async () => {
  const results = await Promise.allSettled(
    Array.from({ length: 12 }, (_, i) => guess(`10.0.2.${i}`))
  );
  const messages = results.map((r) => r.status === 'rejected' && r.reason.message);
  expect(messages.filter((message) => message === WRONG)).toHaveLength(5);
  expect(messages.filter((message) => message === LOCKED)).toHaveLength(7);
});

test('of several setups at the same time one makes an owner', async () => {
  const names = ['first', 'second', 'third', 'fourth'];
  const results = await Promise.allSettled(
    names.map((username) => setUp({ username, clinicName: `Clinic ${username}` }))
  );
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  for (const result of results) {
    if (result.status === 'rejected') expect(result.reason.message).toBe(CLOSED);
  }
  const made = await db.select().from(users);
  expect(made).toHaveLength(1);
  const [settings] = await db.select().from(clinicSettings);
  expect(settings!.clinicName).toBe(`Clinic ${made[0]!.username}`);
});

test('a user who was made inactive also ends the setup', async () => {
  await makeUser(db, { role: 'lab', isActive: false });
  expect(await setup.isSetUp(db)).toBe(true);
  await expect(setUp()).rejects.toThrow(CLOSED);
  expect(await db.$count(users)).toBe(1);
});

test('a setup through another server ends it here too', async () => {
  const here = setup;
  expect(await here.isSetUp(db)).toBe(false);
  setup = await newServer();
  await setUp();

  await expect(here.setUpClinic(db, INPUT, CLIENT)).rejects.toThrow(CLOSED);
  expect(await here.isSetUp(db)).toBe(true);
  expect(await db.$count(users)).toBe(1);
  // For an hour without asking the database.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 59 * 60_000 });
  expect(await here.isSetUp(undefined as never)).toBe(true);
});

test('a database emptied while the server runs can be set up again', async () => {
  await setUp();
  expect(await loginPage()).toContain('Sign in');
  await db.execute('truncate users, login_attempts cascade');

  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60 * 60_000 });
  expect(await loginPage()).toBe('/setup');
  await expect(setUp({ username: 'second' })).resolves.toBeTruthy();
});

test.each([
  [{ password: 'short' }, 'password'],
  [{ password: 'my asha password' }, 'password'],
  [{ username: 'a b' }, 'username'],
  [{ uhidPrefix: 'A1' }, 'uhidPrefix'],
])('with %o nothing is saved, and it is no wrong code', async (input, field) => {
  for (let i = 0; i < 6; i++) {
    await expect(setUp(input)).rejects.toMatchObject({ field });
  }
  await expectNothingMade();
  expect(await db.$count(loginAttempts)).toBe(0);
});

/** What the browser sends, and gets back. */
async function send(input: Partial<typeof INPUT>) {
  const { setUp: action } = await import('@/app/(auth)/setup/actions');
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...INPUT, ...input })) {
    form.set(name, value);
  }
  return action({ ok: false }, form);
}

test('the form signs the owner in and goes to Home', async () => {
  await expect(send({})).rejects.toMatchObject({
    digest: expect.stringMatching(/^NEXT_REDIRECT;\w+;\/;/),
  });
  const names = request.setCookie.mock.calls.map(([name]) => name);
  expect(names).toEqual(['clinic_session', 'clinic_device']);
  // The cookie is the one the limiter knows.
  const device = request.setCookie.mock.calls[1]![1];
  const [attempt] = await db.select().from(loginAttempts);
  expect(attempt).toMatchObject({ username: 'asha', deviceHash: hashDevice(device) });
});

test('the form marks every empty field at once', async () => {
  const blank = { clinicName: '', pharmacyName: ' ', fullName: '', username: '' };
  expect(await send({ ...blank, password: '' })).toEqual({
    ok: false,
    message: 'Not saved yet. Check the form and save it again.',
    fieldErrors: {
      clinicName: 'Enter the name of the clinic.',
      pharmacyName: 'Enter the name of the pharmacy.',
      fullName: 'Enter your name.',
      username: 'Enter a username.',
      password: 'Choose a password.',
    },
  });
  expect(request.setCookie).not.toHaveBeenCalled();
});

test('the code and the password never leave the form', async () => {
  const written: unknown[][] = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void written.push(args));
  }
  const states = [
    await send({ setupCode: 'a wrong guess' }),
    await send({ password: 'short' }),
  ];
  // A broken database quotes the row it was given, with the hash.
  await db.execute('alter table users rename column created_at to created');
  states.push(await send({}));
  await db.execute('alter table users rename column created to created_at');
  expect(states[2]!.message).toMatch(/^Something went wrong/);
  expect(written).toHaveLength(1);
  const redirect = await send({}).catch(({ message, digest }) => ({ message, digest }));

  const stored = [
    await db.select().from(auditLog),
    await db.select().from(loginAttempts),
  ];
  const seen = JSON.stringify([states, written, redirect, stored]);
  for (const secret of [CODE, 'a wrong guess', PASSWORD, 'short', 'scrypt$']) {
    expect(seen).not.toContain(secret);
  }
});

/** The page as HTML, or the address it leads to. */
async function open(page: Promise<{ default: unknown }>): Promise<string> {
  const Page = (await page).default as (props: object) => Promise<ReactElement>;
  try {
    return renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  } catch (error) {
    const digest = String((error as { digest?: string }).digest);
    if (!digest.startsWith('NEXT_REDIRECT')) throw error;
    return digest.split(';')[2]!;
  }
}
const setupPage = () => open(import('@/app/(auth)/setup/page'));
const loginPage = () => open(import('@/app/(auth)/login/page'));

test('the sign-in page and the setup page lead to the one that can be used', async () => {
  expect(await loginPage()).toBe('/setup');
  expect(await setupPage()).toContain('Set up your clinic');
  await setUp();
  expect(await loginPage()).toContain('Sign in');
  expect(await setupPage()).toBe('/login');
});

test.each(['1234567', '12345678'])(
  'with SETUP_CODE %s the setup page says how to add a good one',
  async (code) => {
    vi.stubEnv('SETUP_CODE', code);
    const html = await setupPage();
    expect(html).toContain('Add a setup code first');
    expect(html).toContain('easy to guess, does not count');
    expect(html).not.toContain('<form');
    expect(html).not.toContain(code);
  }
);
