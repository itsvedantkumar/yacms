import { parseArgs } from 'node:util';
import type { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import type { Role } from '@/auth/permissions';
import { getDb } from '@/db/client';
import { role as roleEnum } from '@/db/schema';
import { ValidationError } from '@/domain/errors';
import { insertUser } from '@/services/users';

const USAGE = `Usage: NEW_USER_PASSWORD=... npm run user:create -- \\
  --username <name> --name "<full name>" --role <${roleEnum.enumValues.join('|')}> [--no-force-change]`;

const { values } = parseArgs({
  options: {
    username: { type: 'string' },
    name: { type: 'string' },
    role: { type: 'string' },
    'no-force-change': { type: 'boolean', default: false },
  },
});
const { username, name: fullName } = values;
const role = roleEnum.enumValues.find((value): value is Role => value === values.role);
const password = process.env.NEW_USER_PASSWORD;

if (!username || !fullName || !role || !password) {
  console.error(USAGE);
  process.exit(1);
}

const db = await getDb();
try {
  const mustChangePassword = !values['no-force-change'];
  await insertUser(db, null, { username, fullName, role, password, mustChangePassword });
  console.log(`user:create: ${username} can sign in as ${role}`);
} catch (error) {
  if (!(error instanceof ValidationError)) throw error;
  console.error(`user:create: ${error.message}`);
  process.exitCode = 1;
} finally {
  const { $client } = db as unknown as { $client: Pool | PGlite };
  await ('end' in $client ? $client.end() : $client.close());
}
