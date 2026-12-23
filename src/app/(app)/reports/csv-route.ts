import { logUnexpected } from '@/auth/action';
import type { Actor } from '@/auth/permissions';
import { requireUser } from '@/auth/session';
import { type Db, getDb } from '@/db/client';
import { toCsv } from '@/domain/csv';
import { ForbiddenError } from '@/domain/errors';

type File = { name: string; header: string[]; rows: (string | number | null)[][] };
type Report = (db: Db, actor: Actor, query: URLSearchParams) => Promise<File>;

/** The `GET` behind a "Download CSV" link. The report itself checks the permission. */
export function csvRoute(report: Report) {
  return async function GET(request: Request): Promise<Response> {
    const actor = await requireUser();
    try {
      const query = new URL(request.url).searchParams;
      const { name, header, rows } = await report(await getDb(), actor, query);
      return new Response(toCsv(header, rows), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${name}.csv"`,
          'Cache-Control': 'private, no-store',
        },
      });
    } catch (error) {
      if (error instanceof ForbiddenError) {
        return new Response(error.message, { status: 403 });
      }
      logUnexpected(error, 'csv');
      return new Response('Something went wrong. Please try again.', { status: 500 });
    }
  };
}

/** A number of rupees, so that a spreadsheet can add it up. */
export const rupees = (paise: number) => paise / 100;
