import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, expect, test, vi } from 'vitest';
import { safeNextPath } from '@/auth/next-path';
import { config, proxy } from '@/proxy';

afterEach(() => vi.unstubAllEnvs());

const visit = (path: string, cookie = '') =>
  proxy(new NextRequest(`http://localhost:3000${path}`, { headers: { cookie } }));
const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

test.each([
  ['/patients', '/patients'],
  ['/opd?date=2026-12-23&doctor=2', '/opd?date=2026-12-23&doctor=2'],
  [undefined, '/'],
  [['/a', '/b'], '/'],
  ['', '/'],
  ['patients', '/'],
  ['https://evil.example', '/'],
  ['javascript:alert(1)', '/'],
  ['//evil.example', '/'],
  ['/.//evil.example', '/'],
  ['/\\evil.example', '/'],
  ['/\t/evil.example', '/'],
  ['/\n/evil.example', '/'],
])('next %j goes to %s', (next, expected) => {
  expect(safeNextPath(next)).toBe(expected);
});

test('signed out, a page redirects to login and remembers where', () => {
  const response = visit('/opd?date=2026-12-23');
  expect(response.headers.get('location')).toBe(
    'http://localhost:3000/login?next=%2Fopd%3Fdate%3D2026-12-23'
  );
});

test.each([
  '/login',
  '/setup',
  '/r/abc',
  '/style-guide',
  '/welcome',
  '/api/health',
  '/api/assistant/token/mcp',
  '/api/assistant/token%2Fmcp',
  '/robots.txt',
])('%s is public', (path) => {
  expect(visit(path).headers.get('location')).toBeNull();
});

test.each([
  '/',
  '/login2',
  '/setup/x',
  '/reports',
  '/r',
  '/api/health/x',
  '/api/assistants',
  '/api/patients/search',
  '/change-password',
  '/choose-password',
])('%s is not public', (path) => {
  expect(visit(path).headers.get('location')).toContain('/login?next=');
});

test('only the public demo shows the front page to a new visitor, and only at /', () => {
  const shown = (path: string, cookie?: string) =>
    visit(path, cookie).headers.get('x-middleware-rewrite');
  expect(shown('/')).toBeNull();

  vi.stubEnv('DEMO_PUBLIC', '1');
  expect(shown('/')).toBe('http://localhost:3000/welcome');
  const response = visit('/');
  expect(response.headers.get('location')).toBeNull();
  const policy = response.headers.get('content-security-policy');
  expect(policy).toContain("'nonce-");
  expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(
    policy
  );

  expect(shown('/', 'clinic_session=x')).toBeNull();
  expect(shown('/patients')).toBeNull();
  expect(visit('/patients').headers.get('location')).toContain('/login?next=');
});

test('a server action is left to its own login check, a page visit is not', () => {
  const headers = { 'next-action': 'abc' };
  const url = 'http://localhost:3000/patients';
  const action = proxy(new NextRequest(url, { method: 'POST', headers }));
  expect(action.headers.get('location')).toBeNull();
  expect(proxy(new NextRequest(url, { headers })).headers.get('location')).not.toBeNull();
});
test('the cookie has to be the one this address uses', () => {
  expect(visit('/patients', 'clinic_session=x').headers.get('location')).toBeNull();
  vi.stubEnv('APP_URL', 'https://clinic.example');
  expect(visit('/patients', 'clinic_session=x').headers.get('location')).not.toBeNull();
  expect(
    visit('/patients', '__Host-clinic_session=x').headers.get('location')
  ).toBeNull();
});

test('every response has a policy with its own nonce, also given to the page', () => {
  const first = visit('/login');
  const policy = first.headers.get('content-security-policy');
  expect(policy).toMatch(
    /^default-src 'self'; script-src 'self' 'nonce-[A-Za-z0-9+/=]{20,}' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'$/
  );
  expect(first.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
  expect(visit('/login').headers.get('content-security-policy')).not.toBe(policy);
});

test('eval is allowed in development only', () => {
  vi.stubEnv('NODE_ENV', 'development');
  expect(visit('/login').headers.get('content-security-policy')).toContain(
    "'unsafe-eval'"
  );
});

test('the proxy runs on pages and API routes, not on build files', () => {
  expect(['/', '/patients', '/api/patients/search', '/_nextish'].every(matches)).toBe(
    true
  );
  expect(['/_next/static/a.js', '/favicon.ico'].some(matches)).toBe(false);
});

test('the address of an assistant link does not come through the proxy, all others do', () => {
  const token = 'A-_9'.repeat(11).slice(1);
  const own = [
    ...['', `/${token}`, `/${token}/`, `/${token}?x=1`, '/short'],
    ...[`/${token}/photos`, '/photos'],
  ];
  expect(own.filter((rest) => matches(`/api/assistant${rest}`))).toEqual([]);
  const others = [
    ...['/api/assistants', '/api/assistant/x/y/z', '/api/assistant-x', '/api/assistan'],
    ...[`/x/api/assistant/${token}`, `/r/${token}`, '/settings/assistants'],
  ];
  expect(others.filter((path) => !matches(path))).toEqual([]);
});
