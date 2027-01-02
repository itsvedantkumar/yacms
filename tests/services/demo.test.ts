import { spawnSync } from 'node:child_process';
import { eq } from 'drizzle-orm';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { demoSignIn } from '@/app/(auth)/login/actions';
import LoginPage from '@/app/(auth)/login/page';
import { signInToDemo } from '@/auth/demo-login';
import { signIn } from '@/auth/login';
import type { Actor, Role } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  auditLog,
  clinicSettings,
  loginAttempts,
  patients,
  payoutHeads,
  sessions,
  users,
} from '@/db/schema';
import { DEMO_STAFF } from '@/domain/demo';
import { ForbiddenError, NotFoundError } from '@/domain/errors';
import { createPatient } from '@/services/patients';
import { getSettings, updateSettings } from '@/services/settings';
import { getSummary, listSummaryWork, signSummary } from '@/services/summaries';
import {
  changeOwnPassword,
  createUser,
  insertUser,
  resetPassword,
  setActive,
  setRole,
} from '@/services/users';
import { clinicConfig } from '../../clinic.config';
import { eraseDemo } from '../../scripts/demo/reset';
import { resetDemo } from '../../scripts/demo/seed';
import { createTestDb, type TestDb } from '../helpers/db';
import { makePatient, makeUser } from '../helpers/fixtures';

const request = vi.hoisted(() => ({ db: undefined as unknown, setCookie: vi.fn() }));
vi.mock('@/db/client', () => ({ getDb: async () => request.db }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: request.setCookie }),
}));

const ROLES: Role[] = ['owner', 'front_desk', 'pharmacy', 'lab', 'doctor'];
const PASSWORD = 'correct horse 1';
const CLIENT = { ip: '10.0.0.1', userAgent: 'test' };
const TOO_OFTEN = 'The demo was opened too often from here.';
const SWITCHED_OFF = 'This is switched off in the public demo.';
/** Any one of these makes it a real clinic. */
const REAL_LOGINS = [
  ['another username', { role: 'lab', username: 'asha' }],
  // The setup page suggests "owner".
  ['a real person called owner', { role: 'owner', username: 'owner' }],
  ['a login that was removed', { role: 'lab', username: 'asha', isActive: false }],
  [
    'a namesake of a made-up person',
    { ...DEMO_STAFF.lab, role: 'lab', username: 'asha' },
  ],
] as const;

let testDb: TestDb;
let db: Db;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  request.db = db;
});
afterAll(() => testDb.close());

beforeEach(async () => {
  vi.stubEnv('DEMO_PUBLIC', '1');
  vi.stubEnv('DEMO_BANNER', '1');
  request.setCookie.mockReset();
  await db.execute('truncate users, login_attempts cascade');
  for (const role of ROLES) await makeUser(db, { role, ...DEMO_STAFF[role] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const enter = (role: string, ip = CLIENT.ip) => signInToDemo(db, role, { ...CLIENT, ip });
const enterTimes = async (count: number, ip?: string) => {
  for (let i = 0; i < count; i++) await enter('lab', ip);
};
async function actorOf(role: Role): Promise<Actor> {
  const [user] = await db.select().from(users).where(eq(users.role, role));
  return { id: user!.id, role, name: user!.fullName, doctorId: user!.doctorId };
}

// Signing in without a password

test.each(ROLES)('in the public demo a visitor signs in as %s', async (role) => {
  expect(await enter(role)).toBeTruthy();
  const { id } = await actorOf(role);
  expect(await db.select().from(sessions)).toMatchObject([{ userId: id, ...CLIENT }]);
  const audit = await db.select().from(auditLog).where(eq(auditLog.userId, id));
  expect(audit.map(({ action }) => action)).toEqual(['login']);
});

/** The sign-in page as HTML. */
const loginPage = async () =>
  renderToStaticMarkup(
    (await LoginPage({ searchParams: Promise.resolve({}) })) as ReactElement
  );

async function expectClosed() {
  for (const role of ROLES) await expect(enter(role)).rejects.toThrow(NotFoundError);
  expect(await db.$count(sessions)).toBe(0);
  const html = await loginPage();
  expect(html).not.toContain('Try the demo as');
  expect(html).toContain('Sign in');
}

test.each(
  ['DEMO_PUBLIC', 'DEMO_BANNER'].flatMap((name) =>
    [undefined, '', '0', 'true'].map((value) => [name, value] as const)
  )
)('with %s %j nobody signs in without a password', async (name, value) => {
  vi.stubEnv(name, value);
  await expectClosed();
});

// `DEMO_PUBLIC` set by mistake, or an old deployment of what is a real clinic by now.
test.each(REAL_LOGINS)('a clinic with %s is open to nobody', async (_name, login) => {
  await db.delete(users).where(eq(users.username, login.username));
  await makeUser(db, { fullName: 'Asha Rao', ...login });
  await expectClosed();
});

test('only the five made-up people are open', async () => {
  for (const role of ['frontdesk', 'admin', '', 'null', 'toString', '__proto__']) {
    await expect(enter(role)).rejects.toThrow(NotFoundError);
  }
  await db.update(users).set({ isActive: false }).where(eq(users.username, 'lab'));
  await expect(enter('lab')).rejects.toThrow(NotFoundError);
  expect(await db.$count(sessions)).toBe(0);
});

test('one address opens the demo 20 times in 15 minutes', async () => {
  await enterTimes(20);
  await expect(enter('owner')).rejects.toThrow(TOO_OFTEN);
  await expect(enter('owner', 'elsewhere')).resolves.toBeTruthy();
  expect(await db.$count(sessions)).toBe(21);

  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 14 * 60_000 });
  await expect(enter('owner')).rejects.toThrow(TOO_OFTEN);
  vi.setSystemTime(Date.now() + 2 * 60_000);
  await expect(enter('owner')).resolves.toBeTruthy();
});

// Several connections at once: shows a race only with TEST_DATABASE_URL.
test('sign-ins sent at the same time count each other', async () => {
  await enterTimes(15);
  const results = await Promise.allSettled(
    Array.from({ length: 12 }, () => enter('lab'))
  );
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(5);
});

test('wrong passwords do not keep visitors out, nor visitors those with one', async () => {
  for (const role of ['front_desk', 'lab'] as const) {
    await db.delete(users).where(eq(users.username, DEMO_STAFF[role].username));
    await insertUser(db, null, { ...DEMO_STAFF[role], role, password: PASSWORD });
  }
  const password = { username: 'frontdesk', password: 'a wrong guess', ...CLIENT };
  for (let i = 0; i < 6; i++) await expect(signIn(db, password)).rejects.toThrow();
  await expect(enter('front_desk')).resolves.toBeTruthy();

  await enterTimes(19);
  const lab = { username: 'lab', password: PASSWORD, ...CLIENT };
  await expect(signIn(db, lab)).resolves.toBeTruthy();
});

/** What the browser sends, and gets back. */
async function press(role: string) {
  const form = new FormData();
  form.set('role', role);
  return demoSignIn({ ok: false }, form);
}

test('the button leads to Home, and says "Not found." on any other site', async () => {
  await expect(press('owner')).rejects.toMatchObject({
    digest: expect.stringMatching(/^NEXT_REDIRECT;\w+;\/;/),
  });
  // The cookie of whoever was signed in before goes first. The browser gets no name: no
  // password was typed.
  const names = request.setCookie.mock.calls.map(([name]) => name);
  expect(names).toEqual(['clinic_session', 'clinic_session']);

  request.setCookie.mockReset();
  vi.stubEnv('DEMO_PUBLIC', '');
  expect(await press('owner')).toEqual({ ok: false, message: 'Not found.' });
  expect(request.setCookie).not.toHaveBeenCalled();
});

test('the public demo shows the buttons', async () => {
  expect(await loginPage()).toContain('Try the demo as');
});

// What would lock the next visitor out, or change the sign-in page

test('accounts and clinic details cannot be changed in the public demo', async () => {
  const owner = await actorOf('owner');
  const { id: userId } = await actorOf('lab');
  const everything = async () => [
    await db.select().from(users).orderBy(users.id),
    await db.select().from(clinicSettings),
  ];
  const before = await everything();
  const details = await getSettings(db, owner);
  const newUser = { username: 'mallory', fullName: 'M', password: PASSWORD };
  const attempts = {
    changeOwnPassword: () =>
      changeOwnPassword(
        db,
        owner,
        { currentPassword: PASSWORD, newPassword: 'another secret' },
        CLIENT
      ),
    resetPassword: () => resetPassword(db, owner, { userId, password: PASSWORD }),
    setActive: () => setActive(db, owner, { userId, isActive: false }),
    setRole: () => setRole(db, owner, { userId, role: 'owner' }),
    createUser: () => createUser(db, owner, { ...newUser, role: 'owner' }),
    updateSettings: () => updateSettings(db, owner, { ...details, clinicName: 'Rude' }),
  };
  for (const [name, attempt] of Object.entries(attempts)) {
    const error = await attempt().catch((thrown: unknown) => thrown);
    expect(error, name).toBeInstanceOf(ForbiddenError);
    expect((error as Error).message, name).toBe(SWITCHED_OFF);
  }
  expect(await everything()).toEqual(before);
  expect(await db.$count(loginAttempts)).toBe(0);
});

// Erasing it at every build

const passwords = {
  owner: PASSWORD,
  front_desk: PASSWORD,
  pharmacy: PASSWORD,
  lab: PASSWORD,
  doctor: PASSWORD,
};

test('a reset erases what visitors left and makes the demo again', async () => {
  const actor = await actorOf('front_desk');
  await makePatient(db, { name: 'Rude Word', createdBy: actor.id });
  await enter('owner');
  await db.update(clinicSettings).set({
    clinicName: 'Rude Name',
    address: 'Rude Street',
    clinicGstin: '27AAPFU0939F1ZV',
    receiptFooter: 'Rude footer',
  });

  const now = new Date();
  const first = await resetDemo(db, passwords, now);
  expect(first.patients).toBeGreaterThan(25);
  expect(await db.$count(patients)).toBe(first.patients);
  for (const table of [sessions, loginAttempts]) expect(await db.$count(table)).toBe(0);
  const { clinicName, pharmacyName, uhidPrefix } = clinicConfig;
  const [settings] = await db.select().from(clinicSettings);
  const reviewUrl = 'https://example.com/review';
  expect(settings).toMatchObject({ clinicName, pharmacyName, uhidPrefix, reviewUrl });
  expect(JSON.stringify(settings)).not.toMatch(/Rude|27AAPFU0939F1ZV/);
  // A migration made these, and the reset erases every table.
  const headNames = async () =>
    (await db.select().from(payoutHeads).orderBy(payoutHeads.id)).map(({ name }) => name);
  const firstHeads = ['Surgeon', 'Anaesthetist', 'Instrument rental'];
  expect(await headNames()).toEqual(firstHeads);

  // A visitor signs the summary that waits for the doctor, without a password.
  const doctor = await actorOf('doctor');
  const { toSign, signed } = await listSummaryWork(db, doctor);
  expect([toSign.length, signed.length]).toEqual([1, 1]);
  const { admissionId } = toSign[0]!;
  const { revision, content } = await getSummary(db, doctor, admissionId);
  await signSummary(db, doctor, { admissionId, revision, content, password: '' }, CLIENT);
  expect((await listSummaryWork(db, doctor)).toSign).toEqual([]);

  // The next build does it again, on what this one left.
  await db.insert(payoutHeads).values({ name: 'Rude head' });
  await createPatient(db, await actorOf('front_desk'), {
    ...{ name: 'Rude Word', sex: 'other', birth: { years: 30 } },
  });
  expect(await resetDemo(db, passwords, now)).toEqual(first);
  expect(await db.$count(patients, eq(patients.name, 'Rude Word'))).toBe(0);
  expect(await headNames()).toEqual(firstHeads);
  const again = await listSummaryWork(db, await actorOf('doctor'));
  expect([again.toSign.length, again.signed.length]).toEqual([1, 1]);
  for (const role of ROLES) await expect(enter(role)).resolves.toBeTruthy();
}, 120_000);

// Visitors would find a demo without logins otherwise, for as long as a build takes.
test('the old demo stays until the whole new one is there', async () => {
  const actor = await actorOf('front_desk');
  await makePatient(db, { name: 'From yesterday', createdBy: actor.id });
  const expectOldDemo = async () => {
    expect(await db.select({ name: patients.name }).from(patients)).toEqual([
      { name: 'From yesterday' },
    ]);
    for (const role of ROLES) await expect(enter(role)).resolves.toBeTruthy();
  };

  await expect(resetDemo(db, { ...passwords, lab: 'short' })).rejects.toThrow('Password');
  await expectOldDemo();

  // Now it fails half way through the copy, after the new people are in.
  await db.execute(
    "alter table patients add constraint only_old check (name = 'From yesterday')"
  );
  try {
    await expect(resetDemo(db, passwords)).rejects.toThrow('Failed query');
  } finally {
    await db.execute('alter table patients drop constraint only_old');
  }
  await expectOldDemo();
}, 120_000);

test.each(REAL_LOGINS)('a clinic with %s is never erased', async (_name, login) => {
  await db.delete(users).where(eq(users.username, login.username));
  const { id } = await makeUser(db, { fullName: 'Asha Rao', ...login });
  await makePatient(db, { createdBy: id });
  await db.update(clinicSettings).set({ clinicName: 'Asha Clinic' });
  const count = await db.$count(users);

  await expect(db.transaction(eraseDemo)).rejects.toThrow('logins of a real clinic');
  expect(await db.$count(users)).toBe(count);
  expect(await db.$count(patients)).toBe(1);
  const [settings] = await db.select().from(clinicSettings);
  expect(settings!.clinicName).toBe('Asha Clinic');
});

test.each([
  { DEMO_PUBLIC: '', DEMO_BANNER: '1' },
  { DEMO_PUBLIC: '1', DEMO_BANNER: '' },
])('with %o nothing is erased', async (env) => {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  await expect(db.transaction(eraseDemo)).rejects.toThrow('must both be 1');
  expect(await db.$count(users)).toBe(ROLES.length);
});

test.each([
  ['DEMO_BANNER', { DEMO_BANNER: '' }],
  ['a password', { DEMO_PW_LAB: '' }],
  ['the password of the doctor', { DEMO_PW_DOCTOR: '' }],
])('a build of the public demo without %s stops', (_name, missing) => {
  const { status, stderr } = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/seed-demo.ts'],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        DEMO_PW_OWNER: PASSWORD,
        DEMO_PW_FRONTDESK: PASSWORD,
        DEMO_PW_PHARMACY: PASSWORD,
        DEMO_PW_LAB: PASSWORD,
        DEMO_PW_DOCTOR: PASSWORD,
        // Should it go on all the same, then not into the database of a developer.
        PGLITE_DIR: 'memory://',
        ...missing,
      },
    }
  );
  expect(stderr).toContain('DEMO_PUBLIC also needs');
  expect(status).toBe(1);
});
