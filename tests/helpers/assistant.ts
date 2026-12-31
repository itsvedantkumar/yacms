import { NextRequest } from 'next/server';
import { expect } from 'vitest';
import * as pathRoute from '@/app/api/assistant/[token]/route';
import * as headerRoute from '@/app/api/assistant/route';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { createAssistantLink } from '@/services/assistant-links';

/*
 * Talking to the endpoint as an assistant does. The routes ask `getDb`, so a test that
 * uses this mocks `@/db/client`.
 */

export type Send = {
  method?: 'GET' | 'POST';
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
  /** The token goes into the `Authorization` header instead of the address. */
  isBearer?: boolean;
};

export type ListedTool = {
  name: string;
  annotations: Record<string, boolean>;
  inputSchema: {
    type: string;
    properties: Record<
      string,
      { items?: { oneOf: { properties: { type: { const: string } } }[] } }
    >;
    additionalProperties: boolean;
  };
};
export type AnswerData = Record<string, unknown> & { draft: string; summary: string };
/** Of `result` and `error` one is there, and of `result` what the method answers. */
type Reply = {
  error: { code: number; message: string };
  result: {
    protocolVersion: string;
    instructions: string;
    tools: ListedTool[];
    content: { text: string }[];
    isError?: true;
    structuredContent: AnswerData;
  };
};
export type Sent = { status: number; response: Response; text: string; json: Reply };

export async function send(
  token: string,
  { method = 'POST', isBearer, ...rest }: Send = {}
): Promise<Sent> {
  const body = method === 'GET' ? undefined : (rest.raw ?? JSON.stringify(rest.body));
  const headers = new Headers(
    method === 'GET' ? {} : { 'content-type': 'application/json' }
  );
  if (isBearer) headers.set('authorization', `Bearer ${token}`);
  for (const [name, value] of Object.entries(rest.headers ?? {}))
    headers.set(name, value);
  const url = `http://localhost:3000/api/assistant${isBearer ? '' : `/${token}`}`;
  const request = new NextRequest(url, { method, headers, body });
  const response = isBearer
    ? await headerRoute[method](request)
    : await pathRoute[method](request, { params: Promise.resolve({ token }) });
  const text = await response.text();
  const isJson = response.headers.get('content-type')?.startsWith('application/json');
  const { status } = response;
  return { status, response, text, json: JSON.parse(isJson ? text : '{}') };
}

export const rpc = (
  token: string,
  method: string,
  params?: unknown,
  options: Send = {}
) => send(token, { ...options, body: { jsonrpc: '2.0', id: 7, method, params } });

export type Answer = { text: string; isError?: true; data: AnswerData };

export async function call(
  token: string,
  name: string,
  args: unknown = {}
): Promise<Answer> {
  const { status, text, json } = await rpc(token, 'tools/call', {
    name,
    arguments: args,
  });
  expect(status, text).toBe(200);
  const { content, isError, structuredContent } = json.result;
  return { text: content[0]!.text, isError, data: structuredContent };
}
/** What a tool says when it refuses. */
export async function refusal(
  token: string,
  name: string,
  args: unknown
): Promise<string> {
  const { text, isError, data } = await call(token, name, args);
  expect(isError, text).toBe(true);
  expect(data).toBeUndefined();
  return text;
}
export async function prepare(token: string, changes: unknown[], supplier?: string) {
  const answer = await call(token, 'prepare', { changes, supplier });
  expect(answer.isError, answer.text).toBeUndefined();
  return answer.data;
}
export const save = (token: string, draft: string, addLookAlikes?: boolean) =>
  call(token, 'save', { draft, addLookAlikes });

/** A link that the owner makes for this person. */
export async function linkFor(
  db: Db,
  owner: Actor,
  person: Actor,
  { label = 'Helper', isExtended }: { label?: string; isExtended?: boolean } = {}
) {
  const input = { userId: person.id, label, isExtended };
  const { id, url } = await createAssistantLink(db, owner, input);
  return { id, token: url.split('/').at(-1)! };
}
