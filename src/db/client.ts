import { attachDatabasePool } from '@vercel/functions';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';
import { fillClinicSettings } from './clinic-defaults';
import { connectionStringFor } from './connection-string';
import * as schema from './schema';

/** A connection or an open transaction, on any Postgres driver. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// On globalThis so that hot reload in development does not open a second one.
const cache = globalThis as typeof globalThis & { __clinicDb?: Promise<Db> };

export async function getDb(): Promise<Db> {
  cache.__clinicDb ??= connect().catch((error: unknown) => {
    // Let the next request try again.
    cache.__clinicDb = undefined;
    throw error;
  });
  return cache.__clinicDb;
}

async function connect(): Promise<Db> {
  const { DATABASE_URL, PGLITE_DIR, NODE_ENV } = process.env;
  if (DATABASE_URL) return connectPostgres(DATABASE_URL);
  if (PGLITE_DIR || NODE_ENV !== 'production') {
    return openPglite(PGLITE_DIR || '.data/pglite', NODE_ENV !== 'production');
  }
  throw new Error('DATABASE_URL is not set');
}

function connectPostgres(databaseUrl: string): Db {
  const pool = new pg.Pool({
    connectionString: connectionStringFor(databaseUrl),
    max: 5,
    connectionTimeoutMillis: 10_000,
  });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (error) => console.error('Idle database connection lost', error));
  // Keeps a Vercel function awake until its idle connections are closed.
  attachDatabasePool(pool);
  return drizzlePg({ client: pool, schema });
}

async function openPglite(dataDir: string, runMigrations: boolean): Promise<Db> {
  const { mkdir } = await import('node:fs/promises');
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  await mkdir(dataDir, { recursive: true });
  const db = drizzle({ client: await PGlite.create(dataDir), schema });
  if (runMigrations) {
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    await migrate(db, { migrationsFolder: 'drizzle' });
    await fillClinicSettings(db);
  }
  return db;
}
