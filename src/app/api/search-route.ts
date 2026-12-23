import { z } from 'zod';
import { logUnexpected } from '@/auth/action';
import { type Actor } from '@/auth/permissions';
import { requireUser } from '@/auth/session';
import { type Db, getDb } from '@/db/client';
import { ForbiddenError } from '@/domain/errors';

type Search<Item> = (db: Db, actor: Actor, text: string) => Promise<Item[]>;

const schema = z.object({ q: z.string() });

/**
 * The `POST` behind a `SearchBox`; a `GET` would leave what was typed, such as a patient's
 * name, in the hosting's request log. The search itself checks the permission.
 */
export function searchRoute<Item>(search: Search<Item>) {
  return async function POST(request: Request): Promise<Response> {
    const actor = await requireUser();
    const body = schema.safeParse(await request.json().catch(() => null));
    if (!body.success) return Response.json({ message: 'No text.' }, { status: 400 });
    try {
      const items = await search(await getDb(), actor, body.data.q);
      return Response.json(items, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) {
      if (error instanceof ForbiddenError) {
        return Response.json({ message: error.message }, { status: 403 });
      }
      logUnexpected(error, 'search');
      return Response.json({ message: 'Something went wrong.' }, { status: 500 });
    }
  };
}
