import { logUnexpected } from '@/auth/action';
import { getDb } from '@/db/client';
import { isPublicDemo } from '@/domain/demo';
import { ValidationError } from '@/domain/errors';
import { LINK_IDLE_DAYS, openLink } from '@/services/assistant-links';
import {
  PHOTO_PENDING_MINUTES,
  PHOTO_UPLOAD_BYTES,
  storeUpload,
  UploadRefused,
} from '@/services/photos';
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

/** What the body of a request may be, and the bytes it may have. */
const BODIES = {
  message: {
    types: ['application/json'],
    wrongType: 'expected application/json',
    max: 150_000,
    tooLarge: 'too large',
  },
  upload: {
    types: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
    wrongType: 'expected image/jpeg, image/png, image/webp or application/octet-stream',
    max: PHOTO_UPLOAD_BYTES,
    tooLarge: 'too large: a photo may have 4,000,000 bytes',
  },
};
/** One of them is enough to send a photo. */
const PHOTO_AREAS: readonly string[] = ['stock', 'prescriptions'];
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

/** The same for an upload, which is no JSON-RPC. */
function uploadFailed(error: unknown): Response {
  logUnexpected(error, 'assistant');
  return refused(FAILED, 500);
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
  kind: 'message' | 'page' | 'upload'
): Promise<ToolContext | Response> {
  if (isPublicDemo()) return refused('not found', 404);
  // Only a web page in a browser sends one, and none has any business here.
  if (req.headers.has('origin')) return refused('bad origin', 403);
  // Malformed ones cost no query.
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return refused('not found', 404);
  if (kind !== 'page') {
    const { types, wrongType, max, tooLarge } = BODIES[kind];
    const [type = ''] = (req.headers.get('content-type') ?? '').split(';');
    if (!types.includes(type.trim().toLowerCase())) return refused(wrongType, 415);
    const length = req.headers.get('content-length');
    if (length !== null && !(/^\d+$/.test(length) && Number(length) <= max)) {
      return refused(tooLarge, 413);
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
    return kind === 'upload' ? uploadFailed(error) : failed(error, null);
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
  const { max, tooLarge } = BODIES.message;
  if (Buffer.byteLength(text) > max) return refused(tooLarge, 413);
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

/** One photo, answered with the id that `prepare` takes. No address gives it back. */
export async function assistantUpload(
  req: Request,
  token: string | null
): Promise<Response> {
  const admitted = await admit(req, token, 'upload');
  if (admitted instanceof Response) return admitted;
  const { db, link } = admitted;
  if (!link.areas.some((area) => PHOTO_AREAS.includes(area))) {
    return refused('This link cannot keep photos.', 403);
  }
  const { max, tooLarge } = BODIES.upload;
  try {
    const body = await readBody(req, max);
    if (body === null) return refused(tooLarge, 413);
    if (body.length === 0) return refused('empty', 400);
    const { id } = await storeUpload(db, link, body);
    return json({ photo: id, expiresInMinutes: PHOTO_PENDING_MINUTES }, 200);
  } catch (error) {
    if (error instanceof UploadRefused) return refused(error.message, error.status);
    if (error instanceof ValidationError) return refused(error.message, 400);
    return uploadFailed(error);
  }
}

/** Null when it is longer than `max`: the rest is then not read, whatever length it told. */
async function readBody(req: Request, max: number): Promise<Buffer | null> {
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks, length);
    length += value.length;
    if (length > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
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
