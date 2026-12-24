import { randomBytes } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { sessionCookieName } from '@/auth/cookie';

const PUBLIC_PATHS = ['/login', '/setup', '/style-guide', '/api/health', '/robots.txt'];

/**
 * Sets the content security policy and sends visitors without a session cookie to the
 * login page. It does not check the cookie: `requireUser` does, on every page.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.includes(pathname) || pathname.startsWith('/r/');
  // The browser cannot follow a redirect from here when it submits a server action.
  // `authedAction` sends it to the login page instead.
  const isAction = request.method === 'POST' && request.headers.has('next-action');
  if (!isPublic && !isAction && !request.cookies.has(sessionCookieName())) {
    const login = new URL('/login', request.url);
    login.searchParams.set('next', pathname + search);
    return NextResponse.redirect(login);
  }

  const policy = contentSecurityPolicy(randomBytes(16).toString('base64'));
  // Next.js reads the nonce from the request and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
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

export const config = { matcher: '/((?!_next/|favicon.ico$).*)' };
