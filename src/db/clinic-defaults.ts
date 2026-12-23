import { eq } from 'drizzle-orm';
import { clinicConfig } from '../../clinic.config';
import type { Db } from './client';
import { clinicSettings } from './schema';

/**
 * Fills the blank settings row of a new database from `clinic.config.ts`. After that
 * the owner's edits in Settings count, so a row with a name is never touched.
 */
export async function fillClinicSettings(db: Db): Promise<void> {
  const { clinicName, pharmacyName, uhidPrefix } = clinicConfig;
  await db
    .update(clinicSettings)
    .set({ clinicName, pharmacyName, uhidPrefix })
    .where(eq(clinicSettings.clinicName, ''));
}
