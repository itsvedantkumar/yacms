import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    pgliteTemplate: string;
  }
}

/**
 * Starting an empty PGlite takes seconds; loading a dump takes a fraction of one.
 * So the migrations run once here and each `createTestDb` loads the result.
 */
export default async function setup(project: TestProject) {
  if (process.env.TEST_DATABASE_URL) return;

  const client = new PGlite();
  await migrate(drizzle(client), { migrationsFolder: 'drizzle' });
  const dump = await client.dumpDataDir('none');
  await client.close();

  const dir = await mkdtemp(path.join(tmpdir(), 'clinic-test-'));
  const file = path.join(dir, 'template.tar');
  await writeFile(file, Buffer.from(await dump.arrayBuffer()));
  project.provide('pgliteTemplate', file);

  return () => rm(dir, { recursive: true, force: true });
}
