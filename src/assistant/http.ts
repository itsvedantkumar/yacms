import { logUnexpected } from '@/auth/action';
import { getDb } from '@/db/client';
import { isPublicDemo } from '@/domain/demo';
import { LINK_IDLE_DAYS, openLink } from '@/services/assistant-links';
import {
  answerRequest,
  instructionsFor,
  jsonRpcMessageSchema,
  type RequestId,
  type Rpc,
  rpcError,
  type TokenIn,
} from './protocol';
import type { ToolContext } from './tools';

/** Bytes a request may carry. */
const MAX_BODY = 150_000;
const NO_STORE = { 'Cache-Control': 'no-store' };

const EXPIRED = `This link expired after ${LINK_IDLE_DAYS} days without use. Ask the owner of the clinic app for a new one; this link will not work again.`;
const FAILED =
  'Something went wrong in the clinic app. Nothing was saved. Try again in a minute.';

const json = (body: unknown, status: number) =>
  Response.json(body, { status, headers: NO_STORE });
const refused = (error: string, status: number) => json({ error }, status);
const plain = (text: string, status: number) =>
  new Response(text, {
    status,
    headers: { ...NO_STORE, 'Content-Type': 'text/plain; charset=utf-8' },
  });
const rpc = ({ status, body }: Rpc) => json(body, status);

/** The database cannot be reached, or a defect. The log has no token and no body either. */
function failed(error: unknown, id: RequestId | null): Response {
  logUnexpected(error, 'assistant');
  return rpc(rpcError(id, -32603, FAILED, 500));
}

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearerToken(req: Request): string | null {
  return /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? null;
}

/**
 * What every request has to pass, in this order. A token that is unknown, malformed or
 * turned off gets the same 404, so that nobody learns which links exist.
 */
async function admit(
  req: Request,
  token: string | null,
  kind: 'message' | 'page'
): Promise<ToolContext | Response> {
  if (isPublicDemo()) return refused('not found', 404);
  // Only a web page in a browser sends one, and none has any business here.
  if (req.headers.has('origin')) return refused('bad origin', 403);
  // Malformed ones cost no query.
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return refused('not found', 404);
  if (kind === 'message') {
    const [type = ''] = (req.headers.get('content-type') ?? '').split(';');
    if (type.trim().toLowerCase() !== 'application/json') {
      return refused('expected application/json', 415);
    }
    const length = req.headers.get('content-length');
    if (length !== null && !(/^\d+$/.test(length) && Number(length) <= MAX_BODY)) {
      return refused('too large', 413);
    }
  }
  try {
    const db = await getDb();
    const opened = await openLink(db, token);
    if (opened === null) return refused('not found', 404);
    if (opened === 'limited') return refused('too many requests', 429);
    if (opened === 'expired') {
      return kind === 'message'
        ? rpc(rpcError(null, -32001, EXPIRED, 410))
        : plain(EXPIRED, 410);
    }
    return { db, link: opened.link };
  } catch (error) {
    return failed(error, null);
  }
}

/** One JSON-RPC message, answered with JSON (202 for a notification). */
export async function assistantPost(
  req: Request,
  token: string | null,
  via: TokenIn
): Promise<Response> {
  const admitted = await admit(req, token, 'message');
  if (admitted instanceof Response) return admitted;

  // Some clients send no length.
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY) return refused('too large', 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return rpc(rpcError(null, -32700, 'Parse error', 400));
  }
  const message = jsonRpcMessageSchema.safeParse(raw);
  if (!message.success) {
    const why = Array.isArray(raw) ? 'Batches are not supported' : 'Invalid request';
    return rpc(rpcError(null, -32600, why, 400));
  }
  const { id, method, params = {} } = message.data;
  if (id === undefined) return new Response(null, { status: 202, headers: NO_STORE });

  try {
    const request = { id, method, params };
    return rpc(await answerRequest(req.headers, admitted, via, request));
  } catch (error) {
    return failed(error, id);
  }
}

/** The instructions as plain text. There is no event stream to open. */
export async function assistantGet(
  req: Request,
  token: string | null,
  via: TokenIn
): Promise<Response> {
  const admitted = await admit(req, token, 'page');
  if (admitted instanceof Response) return admitted;
  const accepted = (req.headers.get('accept') ?? '')
    .split(',')
    .map((type) => type.split(';')[0]!.trim().toLowerCase())
    .filter(Boolean);
  if (accepted.length > 0 && accepted.every((type) => type === 'text/event-stream')) {
    const response = refused('no event stream', 405);
    response.headers.set('Allow', 'GET, POST');
    return response;
  }
  return plain(instructionsFor(admitted, via), 200);
}
