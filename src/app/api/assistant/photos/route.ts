import { assistantUpload, bearerToken } from '@/assistant/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The same for an assistant whose token comes in a header. */
export async function POST(request: Request): Promise<Response> {
  return assistantUpload(request, bearerToken(request));
}
