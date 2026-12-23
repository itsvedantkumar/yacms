import { createHash, timingSafeEqual } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db/client';

/** Public and database-free, unless the caller has the key. */
export async function GET(request: Request): Promise<Response> {
  if (!hasHealthKey(request)) return Response.json({ ok: true });
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, db: true });
  } catch (error) {
    console.error('Health check: database unreachable', error);
    return Response.json({ ok: false, db: false }, { status: 503 });
  }
}

function hasHealthKey(request: Request): boolean {
  const expected = process.env.HEALTH_KEY;
  const given = request.headers.get('x-health-key');
  if (!expected || !given) return false;
  // Hashing gives both sides the same length, which timingSafeEqual requires.
  return timingSafeEqual(sha256(given), sha256(expected));
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
