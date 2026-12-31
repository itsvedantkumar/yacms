import { z } from 'zod';
import { linkInstructions } from './instructions';
import type { ToolContext } from './tool';
import { callTool, toolList } from './tools';

/*
 * The Model Context Protocol for one JSON-RPC message: which version, which method, which
 * answer. `http.ts` has the checks before it.
 */

/** One message as MCP sends it; `params` is checked per method. */
export const jsonRpcMessageSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string().max(200), z.number().int()]).optional(),
  method: z.string().min(1).max(100),
  params: z.record(z.string(), z.unknown()).optional(),
});

/** The request `_meta` fields that are read here (MCP 2026-07-28). */
const requestMetaSchema = z
  .object({
    'io.modelcontextprotocol/protocolVersion': z.string().max(40).optional(),
    'io.modelcontextprotocol/clientCapabilities': z
      .record(z.string(), z.unknown())
      .optional(),
  })
  .default({});

/** `tools/call` params; `arguments` is checked per tool. */
const toolCallParamsSchema = z.object({
  name: z.string().max(100),
  arguments: z.record(z.string(), z.unknown()).default({}),
});

/** The stateless revision: no handshake, the version on every request. */
const STATELESS = '2026-07-28';
const LATEST_HANDSHAKE = '2025-11-25';
/** Handshake revisions, newest first; `initialize` answers with one of these. */
const HANDSHAKE = [LATEST_HANDSHAKE, '2025-06-18', '2025-03-26'];
const SUPPORTED = [STATELESS, ...HANDSHAKE];
const SERVER_INFO = { name: 'clinic', title: 'Clinic app', version: '1.0.0' };
const CAPABILITIES = { tools: { listChanged: false } };
const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const META_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities';
const META_SERVER = 'io.modelcontextprotocol/serverInfo';
/** How long a client may cache tools/list and server/discover. */
const LIST_TTL_MS = 3_600_000;

/** Where the token of a link was: in the address, or in the `Authorization` header. */
export type TokenIn = 'path' | 'header';
export type RequestId = string | number;
export type Rpc = { status: number; body: unknown };

export function rpcError(
  id: RequestId | null,
  code: number,
  message: string,
  status: number,
  data?: unknown
): Rpc {
  return { status, body: { jsonrpc: '2.0', id, error: { code, message, data } } };
}

/** An `Mcp-Name` header value, Base64 sentinel decoded. */
function headerName(value: string | null): string | null {
  const encoded = value && /^=\?base64\?(.*)\?=$/.exec(value);
  return encoded ? Buffer.from(encoded[1]!, 'base64').toString('utf8') : value;
}

/** One request, answered: version rules first, then the method. */
export async function answerRequest(
  headers: Headers,
  context: ToolContext,
  via: TokenIn,
  {
    id,
    method,
    params,
  }: { id: RequestId; method: string; params: Record<string, unknown> }
): Promise<Rpc> {
  const parsedMeta = requestMetaSchema.safeParse(params._meta);
  if (!parsedMeta.success) return rpcError(id, -32602, 'Invalid _meta', 400);
  const meta = parsedMeta.data;
  const metaVersion = meta[META_VERSION];
  const headerVersion = headers.get('mcp-protocol-version') ?? undefined;

  if (method === 'initialize') {
    const asked = params.protocolVersion;
    const isKnown = typeof asked === 'string' && HANDSHAKE.includes(asked);
    const result = {
      protocolVersion: isKnown ? asked : LATEST_HANDSHAKE,
      capabilities: CAPABILITIES,
      serverInfo: SERVER_INFO,
      instructions: instructionsFor(context, via),
    };
    return { status: 200, body: { jsonrpc: '2.0', id, result } };
  }

  // A request with neither predates the version header: 2025-03-26.
  const version = metaVersion ?? headerVersion ?? '2025-03-26';
  if (!SUPPORTED.includes(version)) {
    return rpcError(id, -32022, 'Unsupported protocol version', 400, {
      supported: SUPPORTED,
      requested: version,
    });
  }
  if (metaVersion !== undefined && headerVersion !== metaVersion) {
    return rpcError(id, -32020, 'Header mismatch: MCP-Protocol-Version', 400);
  }
  const stateless = version === STATELESS;
  if (stateless) {
    if (metaVersion === undefined) {
      return rpcError(id, -32602, `Missing _meta ${META_VERSION}`, 400);
    }
    if (!meta[META_CAPABILITIES]) {
      return rpcError(id, -32602, `Missing _meta ${META_CAPABILITIES}`, 400);
    }
    if (headers.get('mcp-method') !== method) {
      return rpcError(id, -32020, 'Header mismatch: Mcp-Method', 400);
    }
    if (method === 'tools/call' && headerName(headers.get('mcp-name')) !== params.name) {
      return rpcError(id, -32020, 'Header mismatch: Mcp-Name', 400);
    }
  }

  let result: Record<string, unknown>;
  if (method === 'tools/list') {
    result = { tools: toolList(context.link.areas) };
    if (stateless) Object.assign(result, { ttlMs: LIST_TTL_MS, cacheScope: 'private' });
  } else if (method === 'tools/call') {
    const call = toolCallParamsSchema.safeParse(params);
    if (!call.success) {
      const why = 'Invalid params: name must be a string, arguments an object';
      return rpcError(id, -32602, why, stateless ? 400 : 200);
    }
    const ran = await callTool(context, call.data.name, call.data.arguments);
    if (!ran) return rpcError(id, -32602, 'Unknown tool', stateless ? 400 : 200);
    result = ran;
  } else if (method === 'ping' && !stateless) {
    result = {};
  } else if (method === 'server/discover' && stateless) {
    result = {
      supportedVersions: SUPPORTED,
      capabilities: CAPABILITIES,
      instructions: instructionsFor(context, via),
      ttlMs: LIST_TTL_MS,
      cacheScope: 'private',
    };
  } else {
    return rpcError(id, -32601, 'Method not found', stateless ? 404 : 200);
  }
  if (stateless) {
    Object.assign(result, {
      resultType: 'complete',
      _meta: { [META_SERVER]: SERVER_INFO },
    });
  }
  return { status: 200, body: { jsonrpc: '2.0', id, result } };
}

export function instructionsFor({ link }: ToolContext, via: TokenIn): string {
  const { clinicName, actor, areas } = link;
  return linkInstructions({ clinicName, personName: actor.name, areas, via });
}
