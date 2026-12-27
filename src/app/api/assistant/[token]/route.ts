import { assistantGet, assistantPost } from '@/assistant/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ token: string }> };

/** An assistant link as the owner copies it, for assistants that cannot send a header. */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  return assistantPost(request, (await params).token, 'path');
}

export async function GET(request: Request, { params }: Context): Promise<Response> {
  return assistantGet(request, (await params).token, 'path');
}
