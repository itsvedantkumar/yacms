import { is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { hasOnlyDemoLogins } from '@/auth/demo-login';
import type { Db } from '@/db/client';
import * as schema from '@/db/schema';
import { isPublicDemo } from '@/domain/demo';

const TABLES = Object.values<unknown>(schema).filter(
  (value): value is PgTable => is(value, PgTable) && value !== schema.clinicSettings
);

/**
 * Erases the public demo except its settings, which `resetDemo` then writes over. Nothing on
 * the website calls this. It refuses when any login is not one of the four made-up people.
 * `tx` is a transaction.
 */
export async function eraseDemo(tx: Db): Promise<void> {
  if (!isPublicDemo() || process.env.DEMO_BANNER !== '1') {
    throw new Error('reset-demo: refused, DEMO_PUBLIC and DEMO_BANNER must both be 1');
  }
  if (!(await hasOnlyDemoLogins(tx))) {
    throw new Error(
      'reset-demo: refused, this database has logins of a real clinic. Nothing was erased. Delete DEMO_PUBLIC from the environment variables.'
    );
  }
  await tx.execute(sql`truncate ${sql.join(TABLES, sql`, `)} restart identity cascade`);
}
