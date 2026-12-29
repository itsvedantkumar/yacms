import { assistantUpload } from '@/assistant/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ token: string }> };

/** A photo for a draft of this link, sent as it is. */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  return assistantUpload(request, (await params).token);
}
