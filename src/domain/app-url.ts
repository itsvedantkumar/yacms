/** Public address of the app, without a trailing slash. */
export function appUrl(): string {
  const { APP_URL, VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL, VERCEL_URL } = process.env;
  if (APP_URL) return APP_URL;
  // The address people know. `VERCEL_URL` is a new one for each deployment.
  if (VERCEL_ENV === 'production' && VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (VERCEL_URL) return `https://${VERCEL_URL}`;
  return 'http://localhost:3000';
}
