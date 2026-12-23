import type { Db } from '@/db/client';
import { clinicSettings } from '@/db/schema';

/** The name the owner gave in Settings. Any signed-in user may see it. */
export async function getClinicName(db: Db): Promise<string> {
  const [settings] = await db
    .select({ clinicName: clinicSettings.clinicName })
    .from(clinicSettings);
  return settings!.clinicName;
}
