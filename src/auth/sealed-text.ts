import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { sessionCookieName } from './cookie';

const CIPHER = 'aes-256-gcm';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Makes text such as a patient's name fit for an address: the hosting's request log and the
 * browser's history then hold nothing readable. Only the same sign-in can open it.
 */
export async function sealText(text: string): Promise<string> {
  const key = await sessionKey();
  if (!key) throw new Error('Nobody is signed in');
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(CIPHER, key, nonce);
  const sealed = [cipher.update(text, 'utf8'), cipher.final()];
  return Buffer.concat([nonce, cipher.getAuthTag(), ...sealed]).toString('base64url');
}

/** What `sealText` was given, or nothing for an address of another sign-in or a made-up one. */
export async function openText(sealed: string | string[] | undefined): Promise<string> {
  if (typeof sealed !== 'string') return '';
  const key = await sessionKey();
  const bytes = Buffer.from(sealed, 'base64url');
  if (!key || bytes.length <= NONCE_BYTES + TAG_BYTES) return '';
  const textStart = NONCE_BYTES + TAG_BYTES;
  const options = { authTagLength: TAG_BYTES };
  const decipher = createDecipheriv(CIPHER, key, bytes.subarray(0, NONCE_BYTES), options);
  decipher.setAuthTag(bytes.subarray(NONCE_BYTES, textStart));
  try {
    const text = [decipher.update(bytes.subarray(textStart)), decipher.final()];
    return Buffer.concat(text).toString('utf8');
  } catch {
    return '';
  }
}

/** Not the hash that the database keeps of the same token (`session.ts`). */
async function sessionKey(): Promise<Buffer | null> {
  const token = (await cookies()).get(sessionCookieName())?.value;
  return token ? createHash('sha256').update(`sealed-text:${token}`).digest() : null;
}
