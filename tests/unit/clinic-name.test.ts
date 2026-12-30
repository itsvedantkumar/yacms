import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getDb } from '@/db/client';
import { forgetPublicClinicName, getPublicClinicName } from '@/services/clinic-name';
import { clinicConfig } from '../../clinic.config';

vi.mock('@/db/client', () => ({ getDb: vi.fn() }));

const nameInSettings = (clinicName: string) =>
  vi.mocked(getDb).mockResolvedValue({
    select: () => ({ from: async () => [{ clinicName }] }),
  } as never);

beforeEach(() => {
  forgetPublicClinicName();
  vi.mocked(getDb).mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

test('many visitors in one hour are one question to the database', async () => {
  nameInSettings('Asha Clinic');
  const names = await Promise.all(Array.from({ length: 20 }, getPublicClinicName));
  expect(new Set(names)).toEqual(new Set(['Asha Clinic']));

  nameInSettings('New Name');
  vi.setSystemTime(Date.now() + 59 * 60_000);
  expect(await getPublicClinicName()).toBe('Asha Clinic');
  expect(getDb).toHaveBeenCalledTimes(1);
  vi.setSystemTime(Date.now() + 60_000);
  expect(await getPublicClinicName()).toBe('New Name');
});

test('a change of the name shows at once', async () => {
  nameInSettings('Asha Clinic');
  await getPublicClinicName();
  nameInSettings('New Name');
  forgetPublicClinicName();
  expect(await getPublicClinicName()).toBe('New Name');
});

test('without the database it is the name in clinic.config.ts, for a minute', async () => {
  vi.mocked(getDb).mockRejectedValue(new Error('unreachable'));
  expect(await getPublicClinicName()).toBe(clinicConfig.clinicName);

  nameInSettings('Asha Clinic');
  expect(await getPublicClinicName()).toBe(clinicConfig.clinicName);
  vi.setSystemTime(Date.now() + 60_000);
  expect(await getPublicClinicName()).toBe('Asha Clinic');
});
