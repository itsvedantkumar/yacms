import type { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import { getDb } from '@/db/client';
import { isPublicDemo } from '@/domain/demo';
import { resetDemo, seedDemo } from './demo/seed';

// Runs in every Vercel build, so anything but an unused demo clinic is left alone. Only the
// public demo (`DEMO_PUBLIC=1`) is erased and made again, and that refuses a real clinic.
const {
  DEMO_BANNER,
  DEMO_PW_OWNER,
  DEMO_PW_FRONTDESK,
  DEMO_PW_PHARMACY,
  DEMO_PW_LAB,
  DEMO_PW_DOCTOR,
} = process.env;
const isDemo = DEMO_BANNER === '1';

if (
  isDemo &&
  DEMO_PW_OWNER &&
  DEMO_PW_FRONTDESK &&
  DEMO_PW_PHARMACY &&
  DEMO_PW_LAB &&
  DEMO_PW_DOCTOR
) {
  const db = await getDb();
  try {
    const made = await (isPublicDemo() ? resetDemo : seedDemo)(db, {
      owner: DEMO_PW_OWNER,
      front_desk: DEMO_PW_FRONTDESK,
      pharmacy: DEMO_PW_PHARMACY,
      lab: DEMO_PW_LAB,
      doctor: DEMO_PW_DOCTOR,
    });
    console.log(
      made
        ? `seed-demo: created ${made.patients} patients and ${made.bills} bills`
        : 'seed-demo: skipped, the clinic already has patients or staff'
    );
  } finally {
    const { $client } = db as unknown as { $client: Pool | PGlite };
    await ('end' in $client ? $client.end() : $client.close());
  }
} else if (isPublicDemo()) {
  // Going on would put a sign-in without passwords in front of whatever is in the database.
  throw new Error(
    'seed-demo: DEMO_PUBLIC also needs DEMO_BANNER=1 and all five DEMO_PW_ passwords'
  );
} else {
  const missing = isDemo ? 'a DEMO_PW_ password is missing' : 'DEMO_BANNER is not 1';
  console.log(`seed-demo: skipped, ${missing}`);
}
