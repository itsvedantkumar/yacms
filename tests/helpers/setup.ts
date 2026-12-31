// The suite also runs inside the Vercel build, where these are set: the database
// ones point at the real database, the others change URLs, cookies and checks.
for (const name of [
  'DATABASE_URL',
  'DATABASE_URL_UNPOOLED',
  'PGLITE_DIR',
  'APP_URL',
  'SETUP_CODE',
  'VERCEL_URL',
  'VERCEL_PROJECT_PRODUCTION_URL',
  'VERCEL_ENV',
  'HEALTH_KEY',
  'PHOTO_STORAGE_MB',
  'REQUESTS_GITHUB_REPO',
  'REQUESTS_GITHUB_TOKEN',
  'DEMO_BANNER',
  'DEMO_PUBLIC',
  'DEMO_PW_OWNER',
  'DEMO_PW_FRONTDESK',
  'DEMO_PW_PHARMACY',
  'DEMO_PW_LAB',
  'DEMO_PW_DOCTOR',
]) {
  delete process.env[name];
}
