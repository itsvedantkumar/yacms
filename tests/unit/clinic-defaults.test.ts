import { afterAll, beforeAll, expect, test } from 'vitest';
import { fillClinicSettings } from '@/db/clinic-defaults';
import { clinicSettings } from '@/db/schema';
import { clinicConfig } from '../../clinic.config';
import { createTestDb, type TestDb } from '../helpers/db';

let testDb: TestDb;
beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(() => testDb.close());

test('a new database takes the clinic from the config, and later edits are kept', async () => {
  const { db } = testDb;
  await db.update(clinicSettings).set({ clinicName: '', uhidPrefix: '' });
  await fillClinicSettings(db);
  const { clinicName, pharmacyName, uhidPrefix } = clinicConfig;
  expect(await db.select().from(clinicSettings)).toMatchObject([
    { clinicName, pharmacyName, uhidPrefix },
  ]);

  await db.update(clinicSettings).set({ clinicName: 'Renamed', uhidPrefix: 'NEW' });
  await fillClinicSettings(db);
  expect(await db.select().from(clinicSettings)).toMatchObject([
    { clinicName: 'Renamed', uhidPrefix: 'NEW' },
  ]);
});
