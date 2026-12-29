import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { ForbiddenError, NotFoundError } from '@/domain/errors';
import { type Actor, can, type Permission } from './permissions';
import { requireUser } from './session';

/**
 * First line of every page that needs a permission. Without it the user sees the
 * "Not allowed" page. A page open to every role calls `requireUser` instead.
 */
export async function requirePermission(permission: Permission): Promise<Actor> {
  const actor = await requireUser();
  if (!can(actor, permission)) redirect('/not-allowed');
  return actor;
}

/**
 * Awaits a service call in a page: `await orNotFound(getBill(db, actor, id))`. A record
 * that is missing, or that this role may not see, shows the matching page.
 */
export async function orNotFound<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    if (error instanceof ForbiddenError) redirect('/not-allowed');
    throw error;
  }
}

/** The same for a record whose id is not a number, such as a delivery. */
export function uuidParam(text: string): string {
  if (!z.uuid().safeParse(text).success) notFound();
  return text;
}

const MAX_ID = 2 ** 31 - 1;

/** A record id from the address, such as the `[id]` in `/bills/[id]`. */
export function idParam(text: string): number {
  const id = /^\d{1,10}$/.test(text) ? Number(text) : 0;
  if (id < 1 || id > MAX_ID) notFound();
  return id;
}
