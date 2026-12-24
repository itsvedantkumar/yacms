import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { cookieFlags, DEVICE_DAYS, deviceCookieName } from './cookie';

/*
 * A browser keeps a random value from its first right password on, also after signing out.
 * It opens nothing and says nothing about the user: it only lets `startAttempt` tell the
 * staff's own browsers from a stranger who guesses.
 */

const DEVICE_PATTERN = /^[\w-]{43}$/;

/** The value this browser has, or a new one for `setDeviceCookie`. */
export async function currentDevice(): Promise<string> {
  const device = (await cookies()).get(deviceCookieName())?.value ?? '';
  return DEVICE_PATTERN.test(device) ? device : randomBytes(32).toString('base64url');
}

/** Only after a right password, or setup. */
export async function setDeviceCookie(device: string): Promise<void> {
  const flags = { ...cookieFlags(), maxAge: DEVICE_DAYS * 24 * 60 * 60 };
  (await cookies()).set(deviceCookieName(), device, flags);
}

/** What the database keeps of it. */
export function hashDevice(device: string): string {
  return createHash('sha256').update(device).digest('hex');
}
