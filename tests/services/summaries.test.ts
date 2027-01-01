import crypto from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { signIn } from '@/auth/login';
import { hashPassword } from '@/auth/password';
import type { Actor } from '@/auth/permissions';
import { loadActor } from '@/auth/session';
import type { Db } from '@/db/client';
import {
  admissions,
  auditLog,
  dischargeSummaries,
  doctors,
  loginAttempts,
  users,
} from '@/db/schema';
import { istDate } from '@/domain/dates';
import { DEMO_STAFF } from '@/domain/demo';
import { ForbiddenError, NotFoundError } from '@/domain/errors';
import type { SummaryContent } from '@/domain/summary';
import { updateStay } from '@/services/admissions';
import { updatePatient } from '@/services/patients';
import {
  getSummary,
  reopenSummary,
  saveSummaryDraft,
  signSummary,
  summaryStates,
} from '@/services/summaries';
import { insertUser, resetPassword } from '@/services/users';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAdmission,
  makeDoctor,
  makePatient,
  makeUser,
  updateSettings,
} from '../helpers/fixtures';

const DAY = 86_400_000;
const PASSWORD = 'correct horse 1';
const CLIENT = { ip: '10.0.0.1', userAgent: 'test' };
const WRONG = 'The password is wrong.';
const LOCKED = 'Too many wrong tries.';
const CHANGED = 'Someone else changed this summary. Reload the page to see it.';
const SIGNED = 'This summary is signed. Use "Correct summary" to change it.';
const NOT_LINKED = 'Your login is not linked to a doctor.';

const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
const CONTENT: SummaryContent = {
  dischargeDate: istDate(daysAgo(1)),
  dischargeType: 'lama',
  vitals: { bp: '120/80' },
  diagnosis: 'Secret dengue',
  treatment: 'Secret fluids',
  medicines: [{ name: 'Secretamol 500', dose: '1', when: 'Night', days: '5 days' }],
  followUp: 'Secret visit',
};

let testDb: TestDb;
let db: Db;
let owner: Actor;
let desk: Actor;
/** Two doctors with logins of their own, and an owner who is a third doctor. */
let doctor: Actor;
let otherDoctor: Actor;
let signingOwner: Actor;
let passwordHash: string;
let username: string;
let userNo = 0;
let admissionId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  desk = await makeActor(db, 'front_desk');
  passwordHash = await hashPassword(PASSWORD);
});
afterAll(() => testDb.close());

async function makeSigner(role: 'doctor' | 'owner', name: string): Promise<Actor> {
  const { id: doctorId } = await makeDoctor(db, {
    ...{ name, qualification: 'MBBS', registrationNo: 'MMC 1' },
  });
  userNo += 1;
  username = `signer${userNo}`;
  const { id } = await makeUser(db, {
    ...{ username, role, doctorId, fullName: `Login of ${name}`, passwordHash },
  });
  return (await loadActor(db, id))!;
}

beforeEach(async () => {
  otherDoctor = await makeSigner('doctor', 'Dr Other');
  signingOwner = await makeSigner('owner', 'Dr Owner');
  // The last one, so that `username` is this doctor's.
  doctor = await makeSigner('doctor', 'Dr Asha');
  admissionId = await makeStay();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await db.delete(loginAttempts);
});

async function makeStay(values: Partial<typeof admissions.$inferInsert> = {}) {
  const patient = await makePatient(db, { createdBy: desk.id });
  const { id } = await makeAdmission(db, {
    ...{ patientId: patient.id, doctorId: doctor.doctorId!, createdBy: desk.id },
    ...{ admittedAt: daysAgo(5), status: 'discharged', dischargedAt: daysAgo(1) },
    ...values,
  });
  return id;
}
const save = (
  actor: Actor,
  revision: number | null,
  content: Partial<SummaryContent> = {}
) =>
  saveSummaryDraft(db, actor, {
    ...{ admissionId, revision, content: { ...CONTENT, ...content } },
  });
const sign = (
  actor: Actor,
  revision: number | null,
  { password = PASSWORD, ip = CLIENT.ip, ...content }: SignOptions = {}
) =>
  signSummary(
    db,
    actor,
    { admissionId, revision, password, content: { ...CONTENT, ...content } },
    { ...CLIENT, ip }
  );
type SignOptions = Partial<SummaryContent> & { password?: string; ip?: string };
const read = (actor: Actor, version?: number) =>
  getSummary(db, actor, admissionId, version);
const rows = () =>
  db
    .select()
    .from(dischargeSummaries)
    .where(eq(dischargeSummaries.admissionId, admissionId))
    .orderBy(asc(dischargeSummaries.version));
const log = () =>
  db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entity, 'admission'), eq(auditLog.entityId, admissionId)))
    .orderBy(asc(auditLog.id));
const refusedAt = (field: string) =>
  expect.objectContaining({ name: 'ValidationError', field });

// Drafts

test('a new summary starts with the day of discharge and the texts of the clinic', async () => {
  // After midnight in India, and still the day before in UTC.
  admissionId = await makeStay({
    admittedAt: new Date('2026-12-20T06:00:00Z'),
    dischargedAt: new Date('2026-12-24T20:00:00Z'),
  });
  await updateSettings(db, {
    summaryDiagnosisText: 'Final diagnosis:',
    summaryFollowUpText: 'Come back at once with fever.',
  });
  const start = await read(desk);
  await updateSettings(db, { summaryDiagnosisText: null, summaryFollowUpText: null });
  expect(start).toMatchObject({ version: 1, revision: null, signature: null });
  expect(start.content).toEqual({
    dischargeDate: '2026-12-25',
    dischargeType: null,
    vitals: {},
    diagnosis: 'Final diagnosis:',
    treatment: '',
    medicines: [],
    followUp: 'Come back at once with fever.',
  });
  // Looking at it saves nothing.
  expect(await rows()).toEqual([]);

  admissionId = await makeStay({ status: 'admitted', dischargedAt: null });
  expect((await read(desk)).content.dischargeDate).toBeNull();
});

test('a draft written before the discharge gets its day, unless one was typed', async () => {
  await save(desk, null, { dischargeDate: null });
  expect((await read(doctor)).content.dischargeDate).toBe(istDate(daysAgo(1)));
  await save(desk, 1, { dischargeDate: istDate(daysAgo(2)) });
  expect((await read(doctor)).content.dischargeDate).toBe(istDate(daysAgo(2)));
});

test('the front desk and the doctor write the same draft, one after the other', async () => {
  expect(await save(desk, null)).toEqual({ version: 1, revision: 1 });
  expect(await save(doctor, 1, { diagnosis: ' Malaria ' })).toEqual({
    ...{ version: 1, revision: 2 },
  });
  expect(await read(desk)).toMatchObject({
    ...{ version: 1, revision: 2, signature: null },
    content: { ...CONTENT, diagnosis: 'Malaria' },
  });
  // From a page opened before that, or on which nothing was saved yet.
  await expect(save(desk, 1)).rejects.toThrow(CHANGED);
  await expect(save(desk, null)).rejects.toThrow(CHANGED);
  expect(await rows()).toMatchObject([
    { diagnosis: 'Malaria', createdBy: desk.id, updatedBy: doctor.id },
  ]);
});

test('what cannot be right is not saved, and nothing typed is dropped in silence', async () => {
  const early = { dischargeDate: istDate(daysAgo(6)) };
  await expect(save(desk, null, early)).rejects.toThrow(refusedAt('dischargeDate'));
  const nameless = { name: ' ', dose: '1 tablet', when: '', days: '' };
  const medicines = [...CONTENT.medicines, nameless];
  await expect(save(desk, null, { medicines })).rejects.toThrow(
    refusedAt('medicines.1.name')
  );
  expect(await rows()).toEqual([]);

  // On the day of admission, and a day planned ahead.
  await save(desk, null, { dischargeDate: istDate(daysAgo(5)) });
  await save(desk, 1, { dischargeDate: istDate(daysAgo(-2)) });
});

// Who may do what

test('nobody but the front desk, doctors and owners comes near a summary', async () => {
  await save(desk, null);
  for (const role of ['pharmacy', 'lab'] as const) {
    // A link to a doctor does not help.
    const actor = { ...(await makeActor(db, role)), doctorId: doctor.doctorId };
    for (const attempt of [
      () => read(actor),
      () => save(actor, 1),
      () => sign(actor, 1),
      () => reopenSummary(db, actor, { admissionId }),
      () => summaryStates(db, actor, [admissionId]),
    ]) {
      await expect(attempt()).rejects.toThrow(ForbiddenError);
    }
  }
});

test('the front desk can neither sign nor open a signed summary again', async () => {
  await save(desk, null);
  const linked = { ...desk, doctorId: doctor.doctorId };
  await expect(sign(linked, 1)).rejects.toThrow(ForbiddenError);
  expect((await read(linked)).signer).toBeNull();
  await sign(doctor, 1);
  await expect(reopenSummary(db, linked, { admissionId })).rejects.toThrow(
    ForbiddenError
  );
  expect((await read(desk)).canCorrect).toBe(false);
  expect(await rows()).toHaveLength(1);
});

test("another doctor's stay does not exist for a doctor, whatever is tried", async () => {
  const nobody: Actor = { ...doctor, doctorId: null };
  const missing = new NotFoundError('Admission not found.');
  await expect(getSummary(db, otherDoctor, 2_000_000)).rejects.toThrow(missing);
  const expectNothing = async (actor: Actor) => {
    for (const attempt of [
      () => read(actor),
      () => read(actor, 1),
      () => save(actor, null),
      () => save(actor, 1),
      () => reopenSummary(db, actor, { admissionId }),
    ]) {
      // Nor can he tell it from a number that is not in use.
      await expect(attempt()).rejects.toThrow(missing);
    }
    expect(await summaryStates(db, actor, [admissionId])).toEqual(new Map());
  };
  await expectNothing(otherDoctor);
  await save(desk, null);
  await expectNothing(otherDoctor);
  await expect(sign(otherDoctor, 1)).rejects.toThrow(NotFoundError);
  await expect(sign(otherDoctor, 1, { password: 'nope' })).rejects.toThrow(NotFoundError);
  await sign(doctor, 1);
  await expectNothing(otherDoctor);
  await expect(sign(otherDoctor, 2)).rejects.toThrow(NotFoundError);
  await expectNothing(nobody);
  expect(await db.$count(loginAttempts, eq(loginAttempts.succeeded, false))).toBe(0);
  expect((await log()).map(({ userId }) => userId)).not.toContain(otherDoctor.id);
});

test('an owner who is a doctor signs any stay, in the own name', async () => {
  await save(desk, null);
  expect((await read(signingOwner)).signer).toEqual({
    ...{ name: 'Dr Owner', qualification: 'MBBS' },
  });
  await sign(signingOwner, 1);
  expect(await read(desk)).toMatchObject({
    doctor: { name: 'Dr Asha' },
    signature: { name: 'Dr Owner', qualification: 'MBBS', registrationNo: 'MMC 1' },
  });
});

test('without an active doctor behind the login nobody signs', async () => {
  await save(desk, null);
  expect((await read(owner)).signer).toBeNull();
  await expect(sign(owner, 1)).rejects.toThrow(NOT_LINKED);
  await expect(sign({ ...doctor, doctorId: null }, 1)).rejects.toThrow(NOT_LINKED);
  await db
    .update(doctors)
    .set({ isActive: false })
    .where(eq(doctors.id, doctor.doctorId!));
  expect((await read(doctor)).signer).toBeNull();
  await expect(sign(doctor, 1)).rejects.toThrow(NOT_LINKED);
  expect(await rows()).toMatchObject([{ signedAt: null, revision: 1 }]);
});

// Signing

test('signing saves what stands in the boxes and shuts it', async () => {
  await save(desk, null, { diagnosis: 'Fever' });
  expect(await sign(doctor, 1)).toEqual({ version: 1 });
  const view = await read(desk);
  expect(view).toMatchObject({ version: 1, content: CONTENT, replacedBy: null });
  expect(view.signature).toEqual({
    ...{ name: 'Dr Asha', qualification: 'MBBS', registrationNo: 'MMC 1' },
    at: expect.any(Date),
  });
  for (const revision of [null, 1, 2]) {
    await expect(save(desk, revision)).rejects.toThrow(SIGNED);
    await expect(sign(doctor, revision)).rejects.toThrow(SIGNED);
  }
  expect(await rows()).toMatchObject([
    { signedBy: doctor.id, diagnosis: 'Secret dengue' },
  ]);
});

test('a doctor writes and signs in one go', async () => {
  await sign(doctor, null);
  expect((await log()).map(({ action, detail }) => [action, detail])).toEqual([
    ['summary.create', { version: 1 }],
    ['summary.sign', { version: 1 }],
  ]);
});

test('the signature stays as it was when the list of doctors changes', async () => {
  await sign(doctor, null);
  await db
    .update(doctors)
    .set({ name: 'Dr Asha Rao', qualification: 'MBBS, MD', registrationNo: 'MMC 2' })
    .where(eq(doctors.id, doctor.doctorId!));
  expect((await read(doctor)).signature).toMatchObject({
    ...{ name: 'Dr Asha', qualification: 'MBBS', registrationNo: 'MMC 1' },
  });
});

/** Another name, sex and age for the patient, and another doctor for the stay. */
async function changeStay(name: string) {
  const { patient } = await read(desk);
  await updatePatient(db, desk, {
    ...{ patientId: patient.id, name, sex: 'male', birth: { dob: '2001-02-03' } },
  });
  await updateStay(db, desk, { admissionId, doctorId: otherDoctor.doctorId! });
}
const CHANGED_STAY = {
  patient: { name: 'Ravi Corrected', sex: 'male', dob: '2001-02-03' },
  doctor: { name: 'Dr Other', qualification: 'MBBS' },
};

test('a signed version keeps the patient, the doctor and the clinic it was signed with', async () => {
  admissionId = await makeStay({ status: 'admitted', dischargedAt: null });
  await updateSettings(db, { clinicName: 'Old Clinic' });
  await save(desk, null);
  await sign(doctor, 1);
  const paperOf = async (version?: number) => {
    const { patient, doctor, seller } = await read(desk, version);
    return { patient, doctor, seller };
  };
  const old = await paperOf();
  expect(old).toMatchObject({
    ...{ patient: { sex: 'female', dob: '1990-01-01' }, seller: { name: 'Old Clinic' } },
    doctor: { name: 'Dr Asha', qualification: 'MBBS' },
  });

  await changeStay('Ravi Corrected');
  await updateSettings(db, { clinicName: 'Test Clinic' });
  expect(await paperOf()).toEqual(old);

  // A draft says what holds now, and so does the correction once it is signed.
  const now = { ...CHANGED_STAY, seller: { name: 'Test Clinic' } };
  await reopenSummary(db, signingOwner, { admissionId });
  const { revision } = await read(desk);
  expect(await paperOf()).toMatchObject(now);
  expect(await paperOf(1)).toEqual(old);
  await sign(signingOwner, revision);
  expect(await paperOf()).toMatchObject(now);
  expect(await paperOf(1)).toEqual(old);
});

test('a draft always shows the patient and the doctor as they are now', async () => {
  admissionId = await makeStay({ status: 'admitted', dischargedAt: null });
  await save(desk, null);
  await changeStay('Ravi Corrected');
  expect(await read(desk)).toMatchObject(CHANGED_STAY);
  await save(desk, 1);
  await changeStay('Ravi Again');
  expect((await read(desk)).patient.name).toBe('Ravi Again');
});

test('what was changed while the password was checked is on the paper', async () => {
  admissionId = await makeStay({ status: 'admitted', dischargedAt: null });
  await save(desk, null);
  duringPasswordCheck(() => changeStay('Ravi Corrected'));
  await sign(signingOwner, 1);
  await changeStay('Ravi Again');
  expect(await read(desk)).toMatchObject(CHANGED_STAY);
});

test('a version signed before these were kept shows them as they are now', async () => {
  admissionId = await makeStay({ status: 'admitted', dischargedAt: null });
  await sign(doctor, null);
  await db
    .update(dischargeSummaries)
    .set({
      ...{ patientName: null, patientSex: null, patientDob: null, seller: null },
      ...{ doctorName: null, doctorQualification: null },
    })
    .where(eq(dischargeSummaries.admissionId, admissionId));
  await changeStay('Ravi Corrected');
  expect(await read(desk)).toMatchObject({
    ...{ ...CHANGED_STAY, seller: { name: 'Test Clinic' } },
    signature: { name: 'Dr Asha' },
  });
});

test('what is missing or cannot be true is not signed, and costs no try', async () => {
  await save(desk, null, { diagnosis: 'Fever' });
  for (const [field, value] of [
    ['dischargeDate', null],
    ['dischargeDate', istDate(daysAgo(-1))],
    ['dischargeDate', istDate(daysAgo(6))],
    ['dischargeType', null],
    ['diagnosis', ' '],
    ['treatment', ''],
    ['followUp', '\n'],
  ] as const) {
    await expect(sign(doctor, 1, { [field]: value })).rejects.toThrow(refusedAt(field));
  }
  expect(await db.$count(loginAttempts)).toBe(0);
  // Nothing of it was saved either.
  expect(await rows()).toMatchObject([{ revision: 1, diagnosis: 'Fever' }]);
  // Many go home without medicines, and today is a day like any other.
  await sign(doctor, 1, { medicines: [], vitals: {}, dischargeDate: istDate() });
});

test('a wrong password signs nothing, saves nothing and is logged', async () => {
  await save(desk, null, { diagnosis: 'Fever' });
  const error = await sign(doctor, 1, { password: 'nope' }).catch((e: unknown) => e);
  expect(error).toMatchObject({ message: WRONG, field: 'password' });
  await expect(sign(doctor, 1, { password: '' })).rejects.toThrow(WRONG);
  expect(await rows()).toMatchObject([
    { revision: 1, diagnosis: 'Fever', signedAt: null, signedBy: null },
  ]);
  expect((await log()).at(-1)).toMatchObject({
    ...{ action: 'summary.sign_failed', userId: doctor.id, detail: { version: 1 } },
  });
  await sign(doctor, 1);
});

test('the sixth wrong password in 15 minutes is locked, and the right one with it', async () => {
  await save(desk, null);
  for (let i = 0; i < 5; i++) {
    await expect(sign(doctor, 1, { password: 'nope' })).rejects.toThrow(WRONG);
  }
  await expect(sign(doctor, 1, { password: 'nope' })).rejects.toThrow(LOCKED);
  await expect(sign(doctor, 1)).rejects.toThrow(LOCKED);
  await expect(sign(doctor, 1, { ip: 'elsewhere' })).rejects.toThrow(LOCKED);
  expect(await rows()).toMatchObject([{ signedAt: null, revision: 1 }]);

  // Neither the own sign-in nor another doctor's signature is locked with it.
  const login = { username, password: PASSWORD, ...CLIENT };
  await expect(signIn(db, login)).resolves.toBeTruthy();
  await expect(sign(signingOwner, 1)).resolves.toBeTruthy();
});

test('it opens again after 15 minutes, or with a new password from the owner', async () => {
  await save(desk, null);
  const lock = async () => {
    for (let i = 0; i < 5; i++) {
      await expect(sign(doctor, 1, { password: 'nope' })).rejects.toThrow(WRONG);
    }
    await expect(sign(doctor, 1)).rejects.toThrow(LOCKED);
  };
  await lock();
  await resetPassword(db, owner, { userId: doctor.id, password: 'another horse 2' });
  await expect(sign(doctor, 1)).rejects.toThrow(WRONG);
  for (let i = 0; i < 4; i++) {
    await expect(sign(doctor, 1)).rejects.toThrow(WRONG);
  }
  await expect(sign(doctor, 1, { password: 'another horse 2' })).rejects.toThrow(LOCKED);
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60_000 });
  await sign(doctor, 1, { password: 'another horse 2' });
});

test('failed sign-ins do not stop a signature, nor failed signatures a sign-in', async () => {
  await save(desk, null);
  const failures = (names: (i: number) => string, ip: string, count: number) =>
    db.insert(loginAttempts).values(
      Array.from({ length: count }, (_, i) => ({
        ...{ username: names(i), ip, succeeded: false },
      }))
    );
  // Someone guesses at this login, and all kinds of logins at the address of the clinic.
  await failures(() => username, 'elsewhere', 5);
  await failures((i) => `staff${i}`, CLIENT.ip, 40);
  await sign(doctor, 1);

  await db.delete(loginAttempts);
  await reopenSummary(db, doctor, { admissionId });
  for (const actor of [doctor, otherDoctor, signingOwner]) {
    for (let i = 0; i < 6; i++) await sign(actor, 3, { password: 'no' }).catch(() => {});
  }
  const signingFailures = await db.select().from(loginAttempts);
  // Ten doctors and more, at the one address of the clinic.
  await db.insert(loginAttempts).values(
    Array.from({ length: 5 }, (_, n) =>
      signingFailures.map(({ ip, createdAt }) => ({
        ...{ username: `sign:doctor${n}`, ip, createdAt, succeeded: false },
      }))
    ).flat()
  );
  await expect(
    signIn(db, { username, password: PASSWORD, ...CLIENT })
  ).resolves.toBeTruthy();
});

/** Does this while the server works out whether the password is right. */
function duringPasswordCheck(work: () => Promise<unknown>) {
  const scrypt = crypto.scrypt as (...args: unknown[]) => void;
  vi.spyOn(crypto, 'scrypt').mockImplementationOnce(((...args: unknown[]) => {
    const done = args.pop() as (...result: unknown[]) => void;
    scrypt(...args, async (...result: unknown[]) => {
      await work();
      done(...result);
    });
  }) as typeof crypto.scrypt);
}

test('a password that was replaced while it was checked signs nothing', async () => {
  await save(desk, null);
  duringPasswordCheck(() =>
    db.update(users).set({ passwordHash: 'replaced' }).where(eq(users.id, doctor.id))
  );
  await expect(sign(doctor, 1)).rejects.toThrow(WRONG);
  expect(await rows()).toMatchObject([{ signedAt: null }]);
});

test('a doctor signs only what stood on the screen', async () => {
  await save(desk, null);
  duringPasswordCheck(() => save(desk, 1, { diagnosis: 'Typed meanwhile' }));
  await expect(sign(doctor, 1)).rejects.toThrow(CHANGED);
  expect(await rows()).toMatchObject([
    { revision: 2, diagnosis: 'Typed meanwhile', signedAt: null },
  ]);
});

// Several connections at once: these show a race only with TEST_DATABASE_URL.
test('of two signatures at once one counts', async () => {
  await save(desk, null);
  const both = await Promise.allSettled([sign(doctor, 1), sign(signingOwner, 1)]);
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(both.find((result) => result.status === 'rejected')!.reason).toMatchObject({
    ...{ name: 'ConflictError', message: SIGNED },
  });
  expect((await log()).filter(({ action }) => action === 'summary.sign')).toHaveLength(1);
});

test('of a save and a signature at once one counts, whole', async () => {
  for (let i = 0; i < 5; i++) {
    admissionId = await makeStay();
    await save(desk, null);
    let saved: Promise<PromiseSettledResult<unknown>[]>;
    duringPasswordCheck(async () => {
      saved = Promise.allSettled([save(desk, 1, { diagnosis: 'Typed meanwhile' })]);
    });
    const [signed] = await Promise.allSettled([sign(doctor, 1)]);
    const [other] = await saved!;
    expect([signed.status, other!.status].sort()).toEqual(['fulfilled', 'rejected']);
    expect(await rows()).toMatchObject([
      signed.status === 'fulfilled'
        ? { diagnosis: CONTENT.diagnosis, signedBy: doctor.id }
        : { diagnosis: 'Typed meanwhile', signedBy: null },
    ]);
  }
});

test('of two first drafts at once one is kept', async () => {
  const both = await Promise.allSettled([save(desk, null), save(doctor, null)]);
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(both.find((result) => result.status === 'rejected')!.reason).toMatchObject({
    ...{ name: 'ConflictError', message: CHANGED },
  });
  expect(await rows()).toHaveLength(1);
});

// Correcting

test('a correction is a new version to sign, and the signed one is kept', async () => {
  await sign(doctor, null);
  expect((await read(doctor)).canCorrect).toBe(true);
  expect(await reopenSummary(db, doctor, { admissionId })).toEqual({ version: 2 });
  const open = await read(doctor);
  expect(open).toMatchObject({ version: 2, signature: null, content: CONTENT });
  expect(open.earlier).toMatchObject([{ version: 1, name: 'Dr Asha' }]);
  // Unsigned it is not shown as a paper, not even when asked for by number.
  for (const version of [2, 3]) {
    await expect(read(doctor, version)).rejects.toThrow(NotFoundError);
  }
  expect(await read(doctor, 1)).toMatchObject({
    ...{ version: 1, replacedBy: { version: 2, isSigned: false }, canCorrect: false },
    signature: { name: 'Dr Asha' },
  });

  // A page that was open since before the signature must not undo it.
  for (const revision of [null, 1]) {
    await expect(save(desk, revision)).rejects.toThrow(CHANGED);
  }
  await save(desk, open.revision, { diagnosis: 'Malaria' });
  await sign(doctor, open.revision! + 1, { diagnosis: 'Malaria' });
  expect(await read(desk)).toMatchObject({
    ...{ version: 2, replacedBy: null, content: { diagnosis: 'Malaria' } },
  });
  expect(await read(desk, 1)).toMatchObject({
    ...{ content: CONTENT, replacedBy: { version: 2, isSigned: true } },
  });
  expect((await log()).map(({ action, detail }) => [action, detail])).toEqual([
    ['summary.create', { version: 1 }],
    ['summary.sign', { version: 1 }],
    ['summary.reopen', { version: 2 }],
    ['summary.sign', { version: 2 }],
  ]);
});

test('a draft is saved without the discharge type, and a correction keeps the one that was signed', async () => {
  await save(desk, null, { dischargeType: null });
  expect((await read(desk)).content.dischargeType).toBeNull();
  await sign(doctor, 1, { dischargeType: 'referred' });
  await reopenSummary(db, doctor, { admissionId });
  expect(await read(doctor)).toMatchObject({
    ...{ version: 2, signature: null, content: { dischargeType: 'referred' } },
  });
});

test('a summary signed before there was a discharge type stays as it is, and its correction needs one', async () => {
  await sign(doctor, null);
  await db
    .update(dischargeSummaries)
    .set({ dischargeType: null })
    .where(eq(dischargeSummaries.admissionId, admissionId));
  expect(await read(desk)).toMatchObject({
    ...{ signature: { name: 'Dr Asha' }, content: { dischargeType: null } },
  });
  await reopenSummary(db, doctor, { admissionId });
  const { revision } = await read(doctor);
  await expect(sign(doctor, revision, { dischargeType: null })).rejects.toThrow(
    refusedAt('dischargeType')
  );
  await sign(doctor, revision, { dischargeType: 'routine' });
  expect((await read(desk, 1)).content.dischargeType).toBeNull();
});

test('only the signer and an owner open it again, and only once', async () => {
  await expect(reopenSummary(db, doctor, { admissionId })).rejects.toThrow(NotFoundError);
  await save(desk, null);
  await expect(reopenSummary(db, doctor, { admissionId })).rejects.toThrow(
    'This summary is already open.'
  );
  await sign(signingOwner, 1);
  // It is his patient, but not his signature.
  expect((await read(doctor)).canCorrect).toBe(false);
  await expect(reopenSummary(db, doctor, { admissionId })).rejects.toThrow(
    ForbiddenError
  );
  // An owner who signs for nobody.
  expect((await read(owner)).canCorrect).toBe(true);
  const both = await Promise.allSettled([
    reopenSummary(db, owner, { admissionId }),
    reopenSummary(db, signingOwner, { admissionId }),
  ]);
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(await rows()).toHaveLength(2);
});

test('a stay that is open again keeps its summary', async () => {
  await sign(doctor, null);
  await db
    .update(admissions)
    .set({ status: 'admitted', dischargedAt: null })
    .where(eq(admissions.id, admissionId));
  expect(await read(desk)).toMatchObject({ content: CONTENT, signature: {} });
  await reopenSummary(db, doctor, { admissionId });
  await sign(doctor, (await read(doctor)).revision);
});

// Lists and log

test('the lists show for each stay whether there is a draft or a signature', async () => {
  const draft = admissionId;
  await save(desk, null);
  const none = await makeStay();
  const signed = (admissionId = await makeStay());
  await sign(doctor, null);
  const corrected = (admissionId = await makeStay());
  await sign(doctor, null);
  await reopenSummary(db, doctor, { admissionId });
  const others = await makeStay({ doctorId: otherDoctor.doctorId! });

  const all = [draft, none, signed, corrected, others];
  const expected = new Map([
    [draft, 'draft'],
    [none, 'none'],
    [signed, 'signed'],
    [corrected, 'draft'],
  ]);
  expect(await summaryStates(db, doctor, all)).toEqual(expected);
  expect(await summaryStates(db, desk, all)).toEqual(expected.set(others, 'none'));
  expect(await summaryStates(db, desk, [])).toEqual(new Map());
});

test('nothing that is written about a patient gets into the log', async () => {
  await save(desk, null);
  await sign(doctor, 1, { password: 'nope' }).catch(() => {});
  await sign(doctor, 1);
  await reopenSummary(db, doctor, { admissionId });
  const entries = await log();
  expect(entries.map(({ detail }) => detail)).toEqual([
    ...[{ version: 1 }, { version: 1 }, { version: 1 }, { version: 2 }],
  ]);
  expect(JSON.stringify(entries)).not.toMatch(/secret|asha|nope/i);
});

// The public demo has no password to give

test('only the open demo signs without a password', async () => {
  vi.stubEnv('DEMO_PUBLIC', '1');
  vi.stubEnv('DEMO_BANNER', '1');
  await save(desk, null);
  // With real logins it is a clinic, whatever the settings say.
  expect((await read(doctor)).needsPassword).toBe(true);
  await expect(sign(doctor, 1, { password: '' })).rejects.toThrow(WRONG);
  await expect(sign(doctor, 1, { password: 'nope' })).rejects.toThrow(WRONG);

  const demoDb = await createTestDb();
  try {
    const { id: doctorId } = await makeDoctor(demoDb.db);
    const id = await insertUser(demoDb.db, null, {
      ...{ ...DEMO_STAFF.doctor, role: 'doctor', doctorId, password: PASSWORD },
    });
    const visitor = (await loadActor(demoDb.db, id))!;
    const patient = await makePatient(demoDb.db, { createdBy: id });
    const stay = await makeAdmission(demoDb.db, {
      ...{ patientId: patient.id, doctorId, createdBy: id, admittedAt: daysAgo(5) },
    });
    const input = { admissionId: stay.id, revision: null, content: CONTENT };
    const signDemo = () =>
      signSummary(demoDb.db, visitor, { ...input, password: '' }, CLIENT);
    for (const name of ['DEMO_PUBLIC', 'DEMO_BANNER']) {
      vi.stubEnv(name, '');
      await expect(signDemo()).rejects.toThrow(WRONG);
      vi.stubEnv(name, '1');
    }
    expect((await getSummary(demoDb.db, visitor, stay.id)).needsPassword).toBe(false);
    await expect(signDemo()).resolves.toEqual({ version: 1 });
  } finally {
    await demoDb.close();
  }
});
