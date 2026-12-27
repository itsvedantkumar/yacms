import type { Role } from '@/auth/permissions';
import { ForbiddenError } from './errors';

/**
 * The logins of the made-up clinic, by what they may do. The public demo is known by them:
 * after a change here it refuses to erase what the older version made, and opens to nobody,
 * until that database is emptied by hand.
 */
export const DEMO_STAFF = {
  owner: { username: 'owner', fullName: 'Omkar Example' },
  front_desk: { username: 'frontdesk', fullName: 'Meera Example' },
  pharmacy: { username: 'pharmacy', fullName: 'Farah Example' },
  lab: { username: 'lab', fullName: 'Lalit Example' },
  // One of the doctors in `scripts/demo/catalog.ts`.
  doctor: { username: 'doctor', fullName: 'Dr Demo One' },
} as const satisfies Record<Role, { username: string; fullName: string }>;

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
