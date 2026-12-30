import { type Db, getDb } from '@/db/client';
import { clinicSettings } from '@/db/schema';
import { clinicConfig } from '../../clinic.config';

const REMEMBER_MS = 60 * 60_000;
const REMEMBER_FAILURE_MS = 60_000;

/** The name the owner gave in Settings. Any signed-in user may see it. */
export async function getClinicName(db: Db): Promise<string> {
  const [settings] = await db
    .select({ clinicName: clinicSettings.clinicName })
    .from(clinicSettings);
  return settings!.clinicName;
}

let remembered: { name: Promise<string>; until: number } | undefined;

/**
 * The same name, for pages that open without a login. One question an hour at most: a free
 * database sleeps after five quiet minutes, and a stranger who keeps loading the sign-in
 * page must not keep it awake. Another server may show the old name that long.
 */
export function getPublicClinicName(): Promise<string> {
  if (!remembered || remembered.until <= Date.now()) {
    remembered = { name: readPublicClinicName(), until: Date.now() + REMEMBER_MS };
  }
  return remembered.name;
}

/** After a change, so that this server shows the new name at once. */
export function forgetPublicClinicName(): void {
  remembered = undefined;
}

async function readPublicClinicName(): Promise<string> {
  try {
    return await getClinicName(await getDb());
  } catch {
    // Without the database, a page such as "Page not found" still has a name to show.
    if (remembered) remembered.until = Date.now() + REMEMBER_FAILURE_MS;
    return clinicConfig.clinicName;
  }
}
