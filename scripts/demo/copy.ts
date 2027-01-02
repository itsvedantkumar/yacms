import { getTableColumns, getTableName, sql, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '@/db/client';
import * as schema from '@/db/schema';

/** Parents before the tables that point at them. */
const TABLES: PgTable[] = [
  schema.doctors,
  schema.users,
  schema.assistantLinks,
  schema.assistantDrafts,
  schema.doctorSittings,
  schema.doctorLeaves,
  schema.patients,
  schema.photos,
  schema.services,
  schema.payoutHeads,
  schema.medicines,
  schema.medicineBatches,
  schema.numberSeries,
  schema.admissions,
  schema.dischargeSummaries,
  schema.appointments,
  schema.bills,
  schema.billItems,
  schema.payments,
  schema.admissionCharges,
  schema.payoutSplitRows,
  schema.stockMovements,
  schema.auditLog,
];
/** Bills point back at these two tables, so the column is filled in after the bills. */
const LATER = [
  { table: schema.admissions, column: 'final_bill_id' },
  { table: schema.appointments, column: 'bill_id' },
];

/**
 * Copies the rows of one database into another with the same tables, ids included. Each
 * table is one statement, however many rows it has. `target` is a transaction.
 */
export async function copyRows(source: Db, target: Db): Promise<void> {
  // A migration fills this table. An unused clinic has no split that points at it yet.
  await target.delete(schema.payoutHeads);
  for (const table of TABLES) {
    const rows = await readRows(source, table);
    const leftOut = LATER.filter((later) => later.table === table).map((l) => l.column);
    // Failed logins are logged even in an unused clinic, so these ids can be taken.
    if (table === schema.auditLog) leftOut.push('id');
    const columns = Object.values(getTableColumns(table))
      .map(({ name }) => name)
      .filter((name) => !leftOut.includes(name));
    const list = sql.join(
      columns.map((name) => sql.identifier(name)),
      sql`, `
    );
    await target.execute(sql`insert into ${table} (${list}) overriding system value
      select ${list} from ${rows} as r`);
  }
  for (const { table, column } of LATER) {
    const name = sql.identifier(column);
    await target.execute(sql`update ${table} as t set ${name} = r.${name}
      from ${await readRows(source, table)} as r where r.id = t.id`);
  }

  // New rows carry on from the copied ids. A draft gets its id from the app.
  const counters = TABLES.filter(
    (table) => getTableColumns(table).id?.generatedIdentity
  ).map(
    (table) =>
      sql`setval(pg_get_serial_sequence(${getTableName(table)}, 'id'), (select max(id) from ${table}))`
  );
  const uhid = schema.patientUhidSeq.seqName!;
  const { rows } = (await source.execute(
    sql`select last_value::int as last from ${sql.identifier(uhid)}`
  )) as unknown as { rows: { last: number }[] };
  counters.push(sql`setval(${uhid}, ${rows[0]!.last}::bigint)`);
  await target.execute(sql`select ${sql.join(counters, sql`, `)}`);
}

/** All rows of a table, as something the other database can select from. */
async function readRows(source: Db, table: PgTable): Promise<SQL> {
  const order = 'id' in getTableColumns(table) ? sql`order by t.id` : sql``;
  const { rows } = (await source.execute(
    sql`select coalesce(json_agg(t ${order}), '[]')::text as json from ${table} as t`
  )) as unknown as { rows: { json: string }[] };
  return sql`json_populate_recordset(null::${table}, ${rows[0]!.json}::json)`;
}
