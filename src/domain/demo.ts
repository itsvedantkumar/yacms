import type { Role } from '@/auth/permissions';
import { ForbiddenError } from './errors';

/** The logins of the made-up clinic, by what they may do. */
export const DEMO_USERNAMES = {
  owner: 'owner',
  front_desk: 'frontdesk',
  pharmacy: 'pharmacy',
  lab: 'lab',
} as const satisfies Record<Role, string>;

/**
 * Whether this is a public showcase (`DEMO_PUBLIC=1`): one-click sign-in without a
 * password, a front page, and every build erases the data. Never for a real clinic.
 */
export function isPublicDemo(): boolean {
  return process.env.DEMO_PUBLIC === '1';
}

/** First in whatever could keep the next visitor out or change the sign-in page. */
export function assertNotPublicDemo(): void {
  if (isPublicDemo()) {
    throw new ForbiddenError('This is switched off in the public demo.');
  }
}
