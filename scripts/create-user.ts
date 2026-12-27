import { parseArgs } from 'node:util';
import type { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';
import type { Role } from '@/auth/permissions';
import { getDb } from '@/db/client';
import { role as roleEnum } from '@/db/schema';
import { appUrl } from '@/domain/app-url';
import { ValidationError } from '@/domain/errors';
import { insertUser } from '@/services/users';

const USAGE = `Usage: NEW_USER_PASSWORD=... npm run user:create -- \\
  --username <name> --name "<full name>" --role <${roleEnum.enumValues.join('|')}> \\
  [--doctor-id <n>] [--no-force-change]
A doctor needs --doctor-id: the number in the address of the doctor's page in Settings.`;

const { values } = parseArgs({
  options: {
    username: { type: 'string' },
    name: { type: 'string' },
    role: { type: 'string' },
    'doctor-id': { type: 'string' },
    'no-force-change': { type: 'boolean', default: false },
  },
});
const { username, name: fullName } = values;
const role = roleEnum.enumValues.find((value): value is Role => value === values.role);
const password = process.env.NEW_USER_PASSWORD;
const doctorId = values['doctor-id'] ? Number(values['doctor-id']) : null;
const isWrongId = doctorId !== null && !Number.isSafeInteger(doctorId);

if (!username || !fullName || !role || !password || isWrongId) {
  console.error(USAGE);
  process.exit(1);
}

const db = await getDb();
try {
  const mustChangePassword = !values['no-force-change'];
  const login = { username, fullName, role, doctorId, password, mustChangePassword };
  await insertUser(db, null, login);
  // Without `APP_URL` this computer does not know where the site is.
  const where = process.env.APP_URL
    ? ` at ${appUrl()}/login`
    : '. Also give them the address of your site with /login at its end.';
  console.log(`user:create: ${username} can sign in as ${role}${where}`);
} catch (error) {
  if (!(error instanceof ValidationError)) throw error;
  console.error(`user:create: ${error.message}`);
  process.exitCode = 1;
} finally {
  const { $client } = db as unknown as { $client: Pool | PGlite };
  await ('end' in $client ? $client.end() : $client.close());
}
