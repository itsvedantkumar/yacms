import { randomBytes } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import pg from 'pg';
import { inject } from 'vitest';
import type { Db } from '@/db/client';
import * as schema from '@/db/schema';

export type TestDb = { db: Db; close(): Promise<void> };

/**
 * A new, migrated, empty database for one test file. In-memory PGlite by default;
 * a throwaway database on a real server when `TEST_DATABASE_URL` is set, which is
 * the only way to prove behaviour that needs several connections at once.
 */
export async function createTestDb(): Promise<TestDb> {
  const url = process.env.TEST_DATABASE_URL;
  return url ? createOnServer(url) : createInMemory();
}

async function createInMemory(): Promise<TestDb> {
  const loadDataDir = await openAsBlob(inject('pgliteTemplate'));
  const client = await PGlite.create({ loadDataDir });
  const db = drizzlePglite({ client, schema });
  await nameTestClinic(db);
  return { db, close: () => client.close() };
}

/** Not taken from clinic.config.ts, so that the tests pass for every clinic. */
async function nameTestClinic(db: Db) {
  await db.update(schema.clinicSettings).set({
    clinicName: 'Test Clinic',
    pharmacyName: 'Test Pharmacy',
    uhidPrefix: 'TST',
  });
}

async function createOnServer(serverUrl: string): Promise<TestDb> {
  const name = `t_${randomBytes(8).toString('hex')}`;
  await runOnServer(serverUrl, `create database ${name}`);

  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.href, max: 20 });
  const db = drizzlePg({ client: pool, schema });
  const close = async () => {
    await pool.end();
    await runOnServer(serverUrl, `drop database ${name}`);
  };
  try {
    await migrate(db, { migrationsFolder: 'drizzle' });
    await nameTestClinic(db);
  } catch (error) {
    await close();
    throw error;
  }
  return { db, close };
}

async function runOnServer(connectionString: string, statement: string) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}
