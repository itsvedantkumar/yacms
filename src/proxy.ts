import { randomBytes } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { sessionCookieName } from '@/auth/cookie';
import { isPublicDemo } from '@/domain/demo';

const PUBLIC_PATHS = [
  '/login',
  '/setup',
  '/style-guide',
  '/welcome',
  '/api/health',
  '/robots.txt',
];
// Further below an assistant link there is nothing, but a redirect would repeat its token.
const PUBLIC_PREFIXES = ['/r/', '/api/assistant/'];

/**
 * Sets the content security policy and sends visitors without a session cookie to the
 * login page. It does not check the cookie: `requireUser` does, on every page. In the
 * public demo such a visitor sees the front page at `/`.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const isPublic =
    PUBLIC_PATHS.includes(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const isSignedOut = !request.cookies.has(sessionCookieName());
  // The browser cannot follow a redirect from here when it submits a server action.
  // `authedAction` sends it to the login page instead.
  const isAction = request.method === 'POST' && request.headers.has('next-action');
  const isFrontPage = pathname === '/' && isSignedOut && !isAction && isPublicDemo();
  if (!isPublic && !isAction && isSignedOut && !isFrontPage) {
    const login = new URL('/login', request.url);
    login.searchParams.set('next', pathname + search);
    return NextResponse.redirect(login);
  }

  const policy = contentSecurityPolicy(randomBytes(16).toString('base64'));
  // Next.js reads the nonce from the request and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  const response = isFrontPage
    ? NextResponse.rewrite(new URL('/welcome', request.url), { request: { headers } })
    : NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

function contentSecurityPolicy(nonce: string): string {
  // React needs eval for its error messages in development.
  const devOnly = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${devOnly}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * Not the address of an assistant link, nor that of its photos: Next.js copies the body of
 * a request that comes through here, and when it is too large writes the address, with the
 * token, to the log.
 */
export const config = {
  matcher: '/((?!_next/|favicon.ico$|api/assistant(?:/[^/]+){0,2}/?$).*)',
};
