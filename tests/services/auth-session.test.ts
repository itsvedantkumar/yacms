import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import {
  createSession,
  destroySession,
  loadActor,
  requireUser,
  setSessionCookie,
} from '@/auth/session';
import type { Db } from '@/db/client';
import { sessions, users } from '@/db/schema';
import { setDoctorActive } from '@/services/doctors';
import { getSummary, listSummaryWork } from '@/services/summaries';
import { insertUser, listUsers } from '@/services/users';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAdmission,
  makeDoctor,
  makePatient,
  updateSettings,
} from '../helpers/fixtures';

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
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

const HOUR = 60 * 60_000;
const client = { ip: 'local', userAgent: 'test' };
let testDb: TestDb;
let db: Db;
let userId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  request.db = db;
});
afterAll(() => testDb.close());

let userNo = 0;
beforeEach(async () => {
  userNo += 1;
  request.jar.clear();
  request.set.mockReset();
  request.set.mockImplementation((name: string, value: string) =>
    request.jar.set(name, value)
  );
  userId = await insertUser(db, null, {
    username: `desk${userNo}`,
    fullName: 'Front Desk',
    role: 'front_desk',
    password: 'correct horse 1',
    mustChangePassword: false,
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function signedIn() {
  const token = await createSession(db, userId, client);
  await setSessionCookie(token);
  return token;
}

test('a signed-in user is returned as the actor', async () => {
  await signedIn();
  expect(await requireUser()).toEqual({
    id: userId,
    role: 'front_desk',
    name: 'Front Desk',
    doctorId: null,
    staffBilling: true,
  });
});

test('the actor knows its doctor and whether staff may make bills', async () => {
  const { id: doctorId } = await makeDoctor(db);
  await db.update(users).set({ role: 'doctor', doctorId }).where(eq(users.id, userId));
  const actor = { id: userId, role: 'doctor', name: 'Front Desk', doctorId };
  await signedIn();
  try {
    for (const staffBilling of [false, true]) {
      await updateSettings(db, { staffBilling });
      expect(await requireUser()).toEqual({ ...actor, staffBilling });
      expect(await loadActor(db, userId)).toEqual({ ...actor, staffBilling });
    }
  } finally {
    await updateSettings(db, { staffBilling: true });
  }
});

test('a doctor taken off the list loses the summaries at once, and gets them back', async () => {
  const owner = await makeActor(db, 'owner');
  const { id: doctorId } = await makeDoctor(db);
  await db.update(users).set({ role: 'doctor', doctorId }).where(eq(users.id, userId));
  const { id: patientId } = await makePatient(db, { createdBy: owner.id });
  const stay = { patientId, doctorId, createdBy: owner.id };
  const { id: admissionId } = await makeAdmission(db, stay);
  await signedIn();

  await setDoctorActive(db, owner, { doctorId, isActive: false });
  for (const actor of [await requireUser(), (await loadActor(db, userId))!]) {
    expect(actor).toMatchObject({ id: userId, role: 'doctor', doctorId: null });
    await expect(getSummary(db, actor, admissionId)).rejects.toThrow(
      'Admission not found.'
    );
    expect(await listSummaryWork(db, actor)).toEqual({
      ...{ toSign: [], admitted: [], signed: [] },
    });
  }
  // The staff list still says whose login it is.
  const listed = (await listUsers(db, owner)).find(({ id }) => id === userId);
  expect(listed).toMatchObject({ doctorId });

  await setDoctorActive(db, owner, { doctorId, isActive: true });
  for (const actor of [await requireUser(), (await loadActor(db, userId))!]) {
    expect(actor.doctorId).toBe(doctorId);
    expect((await getSummary(db, actor, admissionId)).admission.id).toBe(admissionId);
    expect((await listSummaryWork(db, actor)).admitted).toMatchObject([{ admissionId }]);
  }
});

test('an actor is loaded without a session, only for a login that works', async () => {
  expect(await loadActor(db, userId)).toMatchObject({ id: userId, role: 'front_desk' });
  await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, userId));
  expect(await loadActor(db, userId)).toMatchObject({ id: userId });
  await db.update(users).set({ isActive: false }).where(eq(users.id, userId));
  expect(await loadActor(db, userId)).toBeUndefined();
  expect(await loadActor(db, 999_999)).toBeUndefined();
});

test('no cookie or a made-up cookie goes to the login page', async () => {
  await expect(requireUser()).rejects.toThrow('redirect /login');
  request.jar.set('clinic_session', 'made-up');
  await expect(requireUser()).rejects.toThrow('redirect /login');
});

test('the token itself is not in the database', async () => {
  const token = await signedIn();
  const rows = await db.select().from(sessions).where(eq(sessions.userId, userId));
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain(token);
});

test('a session ends 12 hours after login', async () => {
  const start = Date.now();
  vi.useFakeTimers({ toFake: ['Date'], now: start });
  await signedIn();
  vi.setSystemTime(start + 12 * HOUR - 1000);
  await expect(requireUser()).resolves.toMatchObject({ id: userId });
  vi.setSystemTime(start + 12 * HOUR);
  await expect(requireUser()).rejects.toThrow('redirect /login');
});

test('after sign-out the old cookie value is useless', async () => {
  const token = await signedIn();
  await destroySession(db);
  expect(request.jar.get('clinic_session')).toBe('');
  request.jar.set('clinic_session', token);
  await expect(requireUser()).rejects.toThrow('redirect /login');
});

test('an inactive user is sent to the login page', async () => {
  await signedIn();
  await db.update(users).set({ isActive: false }).where(eq(users.id, userId));
  await expect(requireUser()).rejects.toThrow('redirect /login');
});

test('a user with a temporary password reaches only the choose-password page', async () => {
  await signedIn();
  await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, userId));
  await expect(requireUser()).rejects.toThrow('redirect /choose-password');
  await expect(requireUser({ allowTemporaryPassword: true })).resolves.toMatchObject({
    id: userId,
  });
});

test.each([
  { url: 'http://localhost:3000', name: 'clinic_session', secure: false },
  { url: 'https://clinic.example', name: '__Host-clinic_session', secure: true },
  { url: 'http://clinic.example', name: '__Host-clinic_session', secure: true },
])('cookie for $url', async ({ url, name, secure }) => {
  vi.stubEnv('APP_URL', url);
  await signedIn();
  const flags = { httpOnly: true, sameSite: 'lax', path: '/', secure };
  expect(request.set).toHaveBeenLastCalledWith(name, expect.any(String), {
    ...flags,
    maxAge: 12 * 60 * 60,
  });
  // A browser ignores a __Host- cookie without the same flags, even when clearing it.
  await destroySession(db);
  expect(request.set).toHaveBeenLastCalledWith(name, '', { ...flags, maxAge: 0 });
});
