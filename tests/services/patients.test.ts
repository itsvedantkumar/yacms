import { and, asc, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { auditLog, patients } from '@/db/schema';
import { ageLabel } from '@/domain/dates';
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors';
import {
  checkPatient,
  createPatient,
  findDuplicates,
  findPatientByNumber,
  getPatient,
  searchPatients,
  updatePatient,
} from '@/services/patients';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor, makePatient } from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let front: Actor;
let lab: Actor;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  front = await makeActor(db, 'front_desk');
  lab = await makeActor(db, 'lab');
});
afterAll(() => testDb.close());
afterEach(() => vi.useRealTimers());

const asha = { name: 'Asha Rao', sex: 'female', birth: { years: 34 } } as const;
const BAD_DETAILS = [
  ['name', { name: '  ' }],
  ['phone', { phone: '5876543210' }],
  ['phone', { phone: '98765' }],
  ['age', { birth: { years: 121 } }],
  ['age', { birth: { years: 1.5 } }],
  ['age', { birth: { years: 1, months: 12 } }],
  ['dob', { birth: { dob: '2025-02-30' } }],
  ['dob', { birth: { dob: '2999-01-01' } }],
  ['dob', { birth: { dob: '1850-01-01' } }],
] as const;
/** The entries about one patient, oldest first. */
const loggedFor = (patientId: number) =>
  db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entity, 'patient'), eq(auditLog.entityId, patientId)))
    .orderBy(asc(auditLog.id));

describe('createPatient', () => {
  test('gives running IDs and stores a typed age as an estimated birth date', async () => {
    const first = await createPatient(db, front, { ...asha, name: '  Asha Rao ' });
    const second = await createPatient(db, lab, asha);
    expect(first).toMatchObject({ uhid: 'TST-000001', name: 'Asha Rao', phone: null });
    expect(second.uhid).toBe('TST-000002');
    expect(first.dobEstimated).toBe(true);
    expect(ageLabel(first.dob)).toBe('34 y');
  });

  test('counts age from the day in India and copes with short months', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-05-30T20:00:00Z') });
    const baby = await createPatient(db, front, {
      ...asha,
      birth: { years: 0, months: 3 },
    });
    expect(baby.dob).toBe('2026-02-28');
    expect(ageLabel(baby.dob)).toBe('3 m');
  });

  test('stores an exact date of birth as exact', async () => {
    const row = await createPatient(db, front, { ...asha, birth: { dob: '2000-02-29' } });
    expect(row).toMatchObject({ dob: '2000-02-29', dobEstimated: false });
  });

  test('is in the audit log, without a word about the patient', async () => {
    const row = await createPatient(db, lab, { ...asha, phone: '9811111110' });
    const logged = await loggedFor(row.id);
    expect(logged).toMatchObject([
      { userId: lab.id, assistantLinkId: null, action: 'patient.create', detail: {} },
    ]);
    expect(JSON.stringify(logged)).not.toMatch(/Asha|98111/);
  });

  test('that is rolled back leaves no entry in the audit log', async () => {
    let id = 0;
    const undone = db.transaction(async (tx) => {
      id = (await createPatient(tx, front, asha)).id;
      throw new Error('stop');
    });
    await expect(undone).rejects.toThrow('stop');
    expect(await loggedFor(id)).toEqual([]);
  });

  test.each(BAD_DETAILS)('refuses a bad %s: %j', async (field, change) => {
    const before = await db.$count(patients);
    await expect(createPatient(db, front, { ...asha, ...change })).rejects.toMatchObject({
      name: 'ValidationError',
      field,
    });
    expect(await db.$count(patients)).toBe(before);
  });
});

describe('checkPatient', () => {
  test.each(BAD_DETAILS)('refuses a bad %s: %j', (field, change) => {
    const refusal = vi.fn();
    try {
      checkPatient({ ...asha, ...change });
    } catch (error) {
      refusal(error);
    }
    expect(refusal).toHaveBeenCalledExactlyOnceWith(expect.any(ValidationError));
    expect(refusal.mock.calls[0]![0]).toMatchObject({ field });
  });

  test('accepts what can be registered', () => {
    expect(() => checkPatient(asha)).not.toThrow();
    expect(() =>
      checkPatient({ ...asha, phone: '9811111119', birth: { dob: '2000-02-29' } })
    ).not.toThrow();
  });
});

describe('updatePatient', () => {
  test('changes details, keeps the ID, and leaves the birth date alone unless given', async () => {
    const row = await createPatient(db, front, { ...asha, phone: '9811111111' });
    const updated = await updatePatient(db, front, {
      patientId: row.id,
      name: 'Asha Iyer',
      sex: 'female',
      address: 'MG Road',
    });
    expect(updated).toMatchObject({
      uhid: row.uhid,
      name: 'Asha Iyer',
      phone: null,
      address: 'MG Road',
      dob: row.dob,
      dobEstimated: true,
    });
    const exact = await updatePatient(db, front, {
      ...asha,
      patientId: row.id,
      birth: { dob: '1991-05-06' },
    });
    expect(exact).toMatchObject({ dob: '1991-05-06', dobEstimated: false });
  });

  test('is in the audit log with the changed fields, never with what they say', async () => {
    const row = await createPatient(db, front, { ...asha, phone: '9811111112' });
    const same = { ...asha, birth: undefined, patientId: row.id, phone: row.phone };
    const logged = () => loggedFor(row.id);
    const registered = { userId: front.id, action: 'patient.create', detail: {} };
    // Only spaces, and the same date of birth.
    await updatePatient(db, front, { ...same, name: ' Asha Rao ' });
    await updatePatient(db, front, { ...same, birth: { years: 34 } });
    expect(await logged()).toMatchObject([registered]);

    // For someone else's receipt, and back again.
    const other = { ...same, name: 'Binu Das', sex: 'male' as const };
    await updatePatient(db, front, { ...other, birth: { years: 51 } });
    await updatePatient(db, front, { ...same, birth: { years: 34 } });
    await updatePatient(db, front, { ...same, phone: null, address: 'MG Road' });
    const entry = { userId: front.id, action: 'patient.update' };
    expect(await logged()).toMatchObject([
      registered,
      { ...entry, detail: { fields: ['name', 'sex', 'dob'] } },
      { ...entry, detail: { fields: ['name', 'sex', 'dob'] } },
      { ...entry, detail: { fields: ['phone', 'address'] } },
    ]);
    expect(JSON.stringify(await logged())).not.toMatch(/Binu|Asha|98111|MG Road/);
  });

  test('is for the front desk, and needs a patient that exists', async () => {
    const row = await createPatient(db, front, asha);
    await expect(updatePatient(db, lab, { ...asha, patientId: row.id })).rejects.toThrow(
      ForbiddenError
    );
    await expect(updatePatient(db, front, { ...asha, patientId: 0 })).rejects.toThrow(
      NotFoundError
    );
    await expect(getPatient(db, front, 0)).rejects.toThrow(NotFoundError);
  });
});

describe('findDuplicates', () => {
  const kiran = { name: 'Kiran De Souza', sex: 'male', birth: { years: 40 } } as const;
  const found = async (change: Partial<Parameters<typeof findDuplicates>[2]>) =>
    (await findDuplicates(db, lab, { ...kiran, ...change })).map((p) => p.id);

  test('finds the same phone number, whoever has it', async () => {
    const phone = '9822222222';
    const first = await createPatient(db, front, { ...asha, name: 'Uma', phone });
    const second = await createPatient(db, front, { ...asha, name: 'Vani', phone });
    expect(await found({ phone })).toEqual([first.id, second.id]);
    expect(await found({ phone: '9822222220' })).toEqual([]);
  });

  test('finds the same name, sex and about the same age, also with a new phone', async () => {
    const { id } = await createPatient(db, front, { ...kiran, phone: '9844444444' });
    expect(await found({})).toEqual([id]);
    expect(await found({ name: ' kiran  DESOUZA', phone: '9844444440' })).toEqual([id]);
    expect(await found({ name: 'Kiran D Souza' })).toEqual([]);
    expect(await found({ sex: 'female' })).toEqual([]);
    for (const years of [38, 42]) expect(await found({ birth: { years } })).toEqual([id]);
    for (const years of [37, 43]) expect(await found({ birth: { years } })).toEqual([]);
  });

  test('puts the same phone number first', async () => {
    const twin = { ...kiran, name: 'Kiran Twin' };
    const named = await createPatient(db, front, twin);
    const phone = '9855555555';
    const phoned = await createPatient(db, front, { ...asha, name: 'Zoya', phone });
    expect(await found({ name: twin.name, phone })).toEqual([phoned.id, named.id]);
  });

  test('refuses what could not be registered', async () => {
    await expect(found({ birth: { years: 121 } })).rejects.toMatchObject({
      field: 'age',
    });
  });
});

test('findPatientByNumber takes the number or its digits, and nothing else', async () => {
  const { id, uhid, name } = await makePatient(db, {
    ...{ createdBy: front.id, uhid: 'TST-000931', name: 'Number Test' },
    phone: '9000000931',
  });
  const found = (typed: string) => findPatientByNumber(db, lab, typed);
  for (const typed of ['TST-000931', 'tst-000931', '000931', '931']) {
    expect(await found(typed)).toEqual({ id, uhid, name });
  }
  for (const typed of ['93', '9310', 'TST-931', name, '9000000931', '%', '']) {
    expect(await found(typed)).toBeNull();
  }
  const doctor = await makeActor(db, 'doctor');
  await expect(findPatientByNumber(db, doctor, uhid)).rejects.toThrow(ForbiddenError);
});

describe('searchPatients', () => {
  const ids = async (q: string) => (await searchPatients(db, lab, q)).map((p) => p.id);

  test('finds by phone prefix, by ID and by part of the name', async () => {
    const row = await makePatient(db, {
      createdBy: front.id,
      uhid: 'TST-704231',
      name: 'Zubeida Khan',
      phone: '9833344455',
    });
    expect(await ids('98333')).toEqual([row.id]);
    expect(await ids('33444')).toEqual([]);
    expect(await ids('704231')).toEqual([row.id]);
    expect(await ids('70423')).toEqual([]);
    expect(await ids('tst-704231')).toEqual([row.id]);
    expect(await ids('TST-70423')).toEqual([]);
    expect(await ids(' BEIDA k ')).toEqual([row.id]);
  });

  test('finds an ID typed without its zeros', async () => {
    const [row] = await db.select().from(patients).where(eq(patients.uhid, 'TST-000002'));
    expect(await ids('02')).toContain(row!.id);
  });

  test('treats % _ and backslash as plain characters', async () => {
    const row = await makePatient(db, { createdBy: front.id, name: 'Odd 100%_\\ name' });
    expect(await ids('100%')).toEqual([row.id]);
    expect(await ids('%_\\')).toEqual([row.id]);
    expect(await ids('%%')).toEqual([]);
    expect(await ids('O_d')).toEqual([]);
  });

  test('returns 20 at most, by name, and nothing for a too short or long text', async () => {
    for (let i = 25; i > 0; i--) {
      await makePatient(db, {
        createdBy: front.id,
        name: `Many ${String(i).padStart(2, '0')}`,
      });
    }
    const names = (await searchPatients(db, front, 'many')).map((p) => p.name);
    expect(names).toHaveLength(20);
    expect(names[0]).toBe('Many 01');
    expect(names).toEqual([...names].sort());
    expect(await ids('m')).toEqual([]);
    expect(await ids('m'.repeat(61))).toEqual([]);
  });
});
