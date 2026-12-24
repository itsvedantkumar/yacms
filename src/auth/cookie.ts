import { appUrl } from '@/domain/app-url';

export const SESSION_HOURS = 12;
export const DEVICE_DAYS = 180;

const isHttps = () => appUrl().startsWith('https://');
const hostName = (name: string) => (isHttps() ? `__Host-${name}` : name);

export const sessionCookieName = () => hostName('clinic_session');
export const deviceCookieName = () => hostName('clinic_device');

/** Also needed to clear a cookie: browsers refuse a `__Host-` cookie without them. */
export function cookieFlags() {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure: isHttps() } as const;
}
