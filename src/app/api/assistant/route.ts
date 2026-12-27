import { assistantGet, assistantPost, bearerToken } from '@/assistant/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** An assistant link whose token comes in a header, which the request log leaves out. */
export async function POST(request: Request): Promise<Response> {
  return assistantPost(request, bearerToken(request), 'header');
}

export async function GET(request: Request): Promise<Response> {
  return assistantGet(request, bearerToken(request), 'header');
}
