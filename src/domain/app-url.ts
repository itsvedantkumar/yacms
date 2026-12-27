/** `localhost`, a computer's name or an address in the own network: no https to be had. */
const OWN_NETWORK = [
  /^[\w-]+$/,
  /^[\w.-]+\.(local|lan|internal|home\.arpa)$/i,
  /^(127|10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\.[\d.]+$/,
  // Private networks over the internet, such as Tailscale: 100.64 to 100.127.
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.[\d.]+$/,
  /^\[(::1|(f[cd]..|fe[89ab].):[\da-f:]+)\]$/i,
];

/**
 * Public address of the app, without a trailing slash. An `APP_URL` on the internet counts as
 * https whatever was typed: with `http://` the sign-in cookies would lose their protection.
 */
export function appUrl(): string {
  const { APP_URL, VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL, VERCEL_URL } = process.env;
  if (APP_URL) {
    const typed = APP_URL.replace(/\/+$/, '');
    const plainHost = /^http:\/\/(\[[^\]]+\]|[^:/]+)/i.exec(typed)?.[1];
    if (plainHost && OWN_NETWORK.some((form) => form.test(plainHost))) return typed;
    return `https://${typed.replace(/^https?:\/\//i, '')}`;
  }
  // The address people know. `VERCEL_URL` is a new one for each deployment.
  if (VERCEL_ENV === 'production' && VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (VERCEL_URL) return `https://${VERCEL_URL}`;
  return 'http://localhost:3000';
}
