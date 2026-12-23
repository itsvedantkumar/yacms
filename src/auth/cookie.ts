import { appUrl } from '@/domain/app-url';

export const SESSION_HOURS = 12;

const isHttps = () => appUrl().startsWith('https://');

export function sessionCookieName(): string {
  return isHttps() ? '__Host-clinic_session' : 'clinic_session';
}

/** Also needed to clear the cookie: browsers refuse a `__Host-` cookie without them. */
export function sessionCookieFlags() {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure: isHttps() } as const;
}
