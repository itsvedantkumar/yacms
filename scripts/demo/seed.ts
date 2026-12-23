import { mock } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Role } from '@/auth/permissions';
import type { Db } from '@/db/client';
import * as schema from '@/db/schema';
import { copyRows } from './copy';
import { playWeek } from './week';

/**
 * Fills an unused clinic with the made-up one and says how much was made, or `null`
 * when the clinic is in use.
 *
 * The week is played in a database inside this process and then copied over, for two
 * reasons. It takes thousands of queries, and a build can be far away from the real
 * database: the copy takes about thirty, in one transaction. And only a database in
 * this process follows a clock that can be set to last Tuesday.
 */
export async function seedDemo(
  target: Db,
  passwords: Record<Role, string>,
  now = new Date()
): Promise<{ patients: number; bills: number } | null> {
  const isUsed =
    (await target.$count(schema.patients)) > 0 || (await target.$count(schema.users)) > 0;
  if (isUsed) return null;
  const [settings] = await target.select().from(schema.clinicSettings);

  const client = await PGlite.create();
  try {
    const practice = drizzle({ client, schema });
    await migrate(practice, { migrationsFolder: 'drizzle' });
    await practice.update(schema.clinicSettings).set(settings!);

    mock.timers.enable({ apis: ['Date'], now });
    try {
      const clock = { set: (at: Date) => mock.timers.setTime(at.getTime()) };
      await playWeek(practice, clock, { now, passwords });
    } finally {
      mock.timers.reset();
    }

    const [filled] = await practice.select().from(schema.clinicSettings);
    await target.transaction(async (tx) => {
      await tx.update(schema.clinicSettings).set(filled!);
      await copyRows(practice, tx);
    });
    return {
      patients: await practice.$count(schema.patients),
      bills: await practice.$count(schema.bills),
    };
  } finally {
    await client.close();
  }
}
