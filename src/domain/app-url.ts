/** `localhost`, a computer's name or an address in the own network: no https to be had. */
const OWN_NETWORK =
  /^([\w-]+|[\w-]+\.local|(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.[\d.]+)$/i;

/**
 * Public address of the app, without a trailing slash. An `APP_URL` on the internet counts as
 * https whatever was typed: with `http://` the sign-in cookies would lose their protection.
 */
export function appUrl(): string {
  const { APP_URL, VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL, VERCEL_URL } = process.env;
  if (APP_URL) {
    const plainHost = /^http:\/\/([^:/]+)/i.exec(APP_URL)?.[1];
    if (plainHost && OWN_NETWORK.test(plainHost)) return APP_URL;
    return `https://${APP_URL.replace(/^https?:\/\//i, '')}`;
  }
  // The address people know. `VERCEL_URL` is a new one for each deployment.
  if (VERCEL_ENV === 'production' && VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (VERCEL_URL) return `https://${VERCEL_URL}`;
  return 'http://localhost:3000';
}
