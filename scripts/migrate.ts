import { mkdir } from 'node:fs/promises';
import { fillClinicSettings } from '@/db/clinic-defaults';
import { connectionStringFor } from '@/db/connection-string';
import * as schema from '@/db/schema';

const migrations = { migrationsFolder: 'drizzle' };
const { VERCEL_ENV } = process.env;
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (url) {
  await migratePostgres(url);
} else if (VERCEL_ENV === 'preview') {
  console.log('db:migrate: skipped, this preview has no database');
} else if (VERCEL_ENV === 'production') {
  throw new Error('DATABASE_URL is not set');
} else {
  await migratePglite(process.env.PGLITE_DIR || '.data/pglite');
}

async function migratePostgres(databaseUrl: string) {
  const { default: pg } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  const client = new pg.Client({ connectionString: connectionStringFor(databaseUrl) });
  await client.connect();
  try {
    const db = drizzle({ client, schema });
    await migrate(db, migrations);
    await fillClinicSettings(db);
  } finally {
    await client.end();
  }
  console.log('db:migrate: Postgres is up to date');
}

async function migratePglite(dataDir: string) {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await mkdir(dataDir, { recursive: true });
  const client = await PGlite.create(dataDir);
  try {
    const db = drizzle({ client, schema });
    await migrate(db, migrations);
    await fillClinicSettings(db);
  } finally {
    await client.close();
  }
  console.log(`db:migrate: PGlite in ${dataDir} is up to date`);
}
