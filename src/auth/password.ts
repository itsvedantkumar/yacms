import crypto from 'node:crypto';
import { ValidationError } from '@/domain/errors';

const COST = { N: 32768, r: 8, p: 3 };
const KEY_BYTES = 32;
const PREFIX = `scrypt$${COST.N}$${COST.r}$${COST.p}$`;

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;

/** Usernames are stored and compared in this form. */
export function normalizeUsername(typed: string): string {
  return typed.trim().toLowerCase();
}

export function assertPasswordRules(password: string, username: string, field: string) {
  const { length } = password.trim();
  if (length < 10 || length > 128) {
    throw new ValidationError('Password must be 10 to 128 characters long.', field);
  }
  if (password.toLowerCase().includes(username)) {
    throw new ValidationError('Password must not contain the username.', field);
  }
}

/** `scrypt$N$r$p$<salt>$<key>`, salt and key in base64. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await deriveKey(password, salt);
  return `${PREFIX}${salt.toString('base64')}$${key.toString('base64')}`;
}

// Belongs to no password. Checking it takes as long as checking a real one.
const DUMMY_HASH = `${PREFIX}${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(KEY_BYTES).toString('base64')}`;

/** Without a stored hash (unknown user) it does the same work and says no. */
export async function verifyPassword(
  password: string,
  storedHash: string = DUMMY_HASH
): Promise<boolean> {
  if (!storedHash.startsWith(PREFIX)) throw new Error('Unknown password hash format');
  const [salt, key] = storedHash.slice(PREFIX.length).split('$');
  const given = await deriveKey(password, Buffer.from(salt, 'base64'));
  return crypto.timingSafeEqual(given, Buffer.from(key, 'base64'));
}

/** Spaces around it do not count: copying a password easily brings one along. */
function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  const options = { ...COST, maxmem: 64 * 1024 * 1024 };
  return new Promise((resolve, reject) => {
    crypto.scrypt(password.trim(), salt, KEY_BYTES, options, (error, key) =>
      error ? reject(error) : resolve(key)
    );
  });
}
