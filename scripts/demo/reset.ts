import { is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '@/db/client';
import { fillClinicSettings } from '@/db/clinic-defaults';
import * as schema from '@/db/schema';
import { isPublicDemo } from '@/domain/demo';
import { STAFF } from './week';

const TABLES = Object.values<unknown>(schema).filter(
  (value): value is PgTable => is(value, PgTable) && value !== schema.clinicSettings
);

/** The settings row of a new database, as the migrations make it. */
const BLANK_SETTINGS = {
  clinicName: '',
  address: '',
  phone: '',
  clinicGstin: null,
  registrationNo: null,
  pharmacyName: '',
  pharmacyGstin: null,
  drugLicenceNo: null,
  uhidPrefix: '',
  receiptFooter: '',
  ipdMedicinesExempt: true,
};

/**
 * Erases the public demo, for `seedDemo` to fill it again. Nothing on the website calls
 * this. It refuses when any login is not one of the four made-up people: by username, and
 * by name too, because a real clinic may well have an "owner" and a "pharmacy".
 */
export async function resetDemo(db: Db): Promise<void> {
  if (!isPublicDemo() || process.env.DEMO_BANNER !== '1') {
    throw new Error('reset-demo: refused, DEMO_PUBLIC and DEMO_BANNER must both be 1');
  }
  await db.transaction(async (tx) => {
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
    await tx.update(schema.clinicSettings).set(BLANK_SETTINGS);
    await fillClinicSettings(tx);
  });
}
