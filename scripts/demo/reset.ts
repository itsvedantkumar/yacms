import { is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '@/db/client';
import * as schema from '@/db/schema';
import { isPublicDemo } from '@/domain/demo';
import { STAFF } from './week';

const TABLES = Object.values<unknown>(schema).filter(
  (value): value is PgTable => is(value, PgTable) && value !== schema.clinicSettings
);

/**
 * Erases the public demo except its settings, which `resetDemo` then writes over. Nothing on
 * the website calls this. It refuses when any login is not one of the four made-up people:
 * by username, and by name too, because a real clinic may well have an "owner" and a
 * "pharmacy". `tx` is a transaction.
 */
export async function eraseDemo(tx: Db): Promise<void> {
  if (!isPublicDemo() || process.env.DEMO_BANNER !== '1') {
    throw new Error('reset-demo: refused, DEMO_PUBLIC and DEMO_BANNER must both be 1');
  }
  const { username, fullName } = schema.users;
  const logins = await tx.select({ username, fullName }).from(schema.users);
  const isMadeUp = (login: (typeof logins)[number]) =>
    Object.values(STAFF).some(
      (made) => made.username === login.username && made.fullName === login.fullName
    );
  if (!logins.every(isMadeUp)) {
    throw new Error(
      'reset-demo: refused, this database has logins of a real clinic. Nothing was erased. Delete DEMO_PUBLIC from the environment variables.'
    );
  }
  await tx.execute(sql`truncate ${sql.join(TABLES, sql`, `)} restart identity cascade`);
}
