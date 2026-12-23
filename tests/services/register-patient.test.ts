import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { Actor } from '@/auth/permissions';
import { registerPatient } from '@/components/patients/actions';
import { NEW_PATIENT } from '@/components/patients/patient-fields';
import { getDb } from '@/db/client';
import { patients } from '@/db/schema';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor } from '../helpers/fixtures';

const requireUser = vi.hoisted(() => vi.fn<() => Promise<Actor>>());
vi.mock('@/auth/session', () => ({ requireUser }));
vi.mock('@/db/client', () => ({ getDb: vi.fn() }));

let testDb: TestDb;
beforeAll(async () => {
  testDb = await createTestDb();
  vi.mocked(getDb).mockResolvedValue(testDb.db);
  requireUser.mockResolvedValue(await makeActor(testDb.db, 'pharmacy'));
});
afterAll(() => testDb.close());

const register = (name: string, isSurelyNew = false, phone = '98765 43210') =>
  registerPatient(
    { ok: false },
    {
      ...NEW_PATIENT,
      name,
      sex: 'female',
      years: '34',
      phone,
      isSurelyNew,
    }
  );

test('a phone number on file shows its patients and saves only after a clear no', async () => {
  const first = await register('Asha');
  expect(first.data!.patient).toMatchObject({ name: 'Asha', phone: '9876543210' });

  const second = await register('Sunita');
  expect(second.data!.duplicates!.map((patient) => patient.name)).toEqual(['Asha']);
  expect(await testDb.db.$count(patients)).toBe(1);

  const sure = await register('Sunita', true);
  expect(sure.data!.patient).toMatchObject({ name: 'Sunita' });
});

test.each(['', '98111 11111'])(
  'the same name, sex and age asks too, with the phone "%s"',
  async (phone) => {
    const before = await testDb.db.$count(patients);
    const again = await register(' ASHA', false, phone);
    expect(again.data!.duplicates).toMatchObject([{ name: 'Asha' }]);
    expect(await testDb.db.$count(patients)).toBe(before);
  }
);
