import { z } from 'zod';
import { logUnexpected } from '@/auth/action';
import { requireUser } from '@/auth/session';
import { getDb } from '@/db/client';
import { NotFoundError } from '@/domain/errors';
import { readPhoto } from '@/services/photos';

type Context = { params: Promise<{ id: string }> };

/** A kept photo at full size. `readPhoto` checks who may see it. */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const actor = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return notFound();
  try {
    const { content } = await readPhoto(await getDb(), actor, id);
    return new Response(content as Buffer<ArrayBuffer>, {
      headers: {
        'Content-Type': 'image/webp',
        'Content-Disposition': `inline; filename="photo-${id.slice(0, 8)}.webp"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (error instanceof NotFoundError) return notFound();
    logUnexpected(error, 'photo');
    return new Response('Something went wrong. Please try again.', { status: 500 });
  }
}

const notFound = () => new Response('Not found', { status: 404 });
