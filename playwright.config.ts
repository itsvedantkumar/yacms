import { defineConfig, devices } from '@playwright/test';

const PORT = 3210;
const { DATABASE_URL = '', LIVE_BASE_URL, SHOTS } = process.env;
const baseURL = LIVE_BASE_URL || `http://localhost:${PORT}`;
const PGLITE_DIR = DATABASE_URL ? '' : '.data/e2e';

/**
 * `npm run build` first: the tests run against `next start` with a fresh database.
 *
 * With `LIVE_BASE_URL` they run against that address instead, and no server is started.
 * Only `live-smoke` is made for that; the passwords come from `E2E_USER_<ROLE>` and
 * `E2E_PW_<ROLE>`.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  // Takes pictures for people to look at, which is not a check: `SHOTS=1`.
  testIgnore: SHOTS ? [] : 'screens.spec.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // One server and one database behind all tests; PGlite answers one query at a time.
  workers: 3,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL, locale: 'en-IN', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'webkit',
      use: { ...devices['iPhone 14'], viewport: { width: 393, height: 852 } },
    },
  ],
  webServer: LIVE_BASE_URL
    ? undefined
    : {
        command: [
          'rm -rf .data/e2e',
          'tsx scripts/migrate.ts',
          'tsx scripts/seed-e2e.ts',
          `next start -p ${PORT}`,
        ].join(' && '),
        url: `${baseURL}/api/health`,
        // Always a server with a fresh seed, never one that happens to be running.
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
          // Set even when empty, so that `.env.local` cannot fill them in.
          DATABASE_URL,
          DATABASE_URL_UNPOOLED: '',
          PGLITE_DIR,
          APP_URL: baseURL,
          DEMO_BANNER: '1',
        },
      },
});
