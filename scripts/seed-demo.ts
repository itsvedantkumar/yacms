import type { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import { getDb } from '@/db/client';
import { seedDemo } from './demo/seed';

// Runs in every Vercel build, so anything but an unused demo clinic is left alone.
const { DEMO_BANNER, DEMO_PW_OWNER, DEMO_PW_FRONTDESK, DEMO_PW_PHARMACY, DEMO_PW_LAB } =
  process.env;

if (DEMO_BANNER !== '1') {
  console.log('seed-demo: skipped, DEMO_BANNER is not 1');
} else if (!DEMO_PW_OWNER || !DEMO_PW_FRONTDESK || !DEMO_PW_PHARMACY || !DEMO_PW_LAB) {
  console.log('seed-demo: skipped, a DEMO_PW_ password is missing');
} else {
  const db = await getDb();
  try {
    const made = await seedDemo(db, {
      owner: DEMO_PW_OWNER,
      front_desk: DEMO_PW_FRONTDESK,
      pharmacy: DEMO_PW_PHARMACY,
      lab: DEMO_PW_LAB,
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
}
