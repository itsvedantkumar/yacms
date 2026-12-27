import { defineConfig, devices } from '@playwright/test';
import { DEMO_PASSWORDS, LOCKED_BILLS_FILE, SETUP_CODE } from './tests/e2e/seed-data';

// The first of four ports, for a second copy of the project that is tested meanwhile.
const PORT = Number(process.env.E2E_PORT || 3210);
const SETUP_URL = `http://localhost:${PORT + 1}`;
const DEMO_URL = `http://localhost:${PORT + 2}`;
const LOCKED_URL = `http://localhost:${PORT + 3}`;
const { DATABASE_URL = '', LIVE_BASE_URL, SHOTS } = process.env;
const baseURL = LIVE_BASE_URL || `http://localhost:${PORT}`;

const SETUP_SPEC = 'setup.spec.ts';
const DEMO_SPEC = 'demo-public.spec.ts';
const LOCKED_SPEC = 'locked.spec.ts';
const testIgnore = [
  SETUP_SPEC,
  DEMO_SPEC,
  LOCKED_SPEC,
  // Takes pictures for people to look at, which is not a check: `SHOTS=1`.
  ...(SHOTS ? [] : ['screens.spec.ts']),
  // Every job of a whole clinic, one after the other, on a deployed one, and the switch
  // that leaves all billing to the owner there.
  ...(LIVE_BASE_URL ? [] : ['live-product.spec.ts', 'live-locked.spec.ts']),
];
const laptop = {
  ...devices['Desktop Chrome'],
  viewport: LIVE_BASE_URL ? { width: 1440, height: 900 } : { width: 1280, height: 800 },
};
const phone = { ...devices['iPhone 14'], viewport: { width: 393, height: 852 } };

/** `next start` at this address, once the scripts have made its database. */
function server(url: string, scripts: string[], env: Record<string, string>) {
  return {
    command: [...scripts, `next start -p ${new URL(url).port}`].join(' && '),
    url: `${url}/api/health`,
    // Always a server with a fresh seed, never one that happens to be running.
    reuseExistingServer: false,
    timeout: 240_000,
    // Set even when empty, so that `.env.local` cannot fill them in.
    env: { DATABASE_URL_UNPOOLED: '', APP_URL: url, DEMO_PUBLIC: '', ...env },
  };
}

/**
 * `npm run build` first: the tests run against `next start` with a fresh database.
 *
 * With `LIVE_BASE_URL` they run against that address instead, and no server is started.
 * Only `live-smoke`, `live-product` and `live-locked` are made for that; the passwords come
 * from `E2E_USER_<ROLE>` and `E2E_PW_<ROLE>`.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // One database behind nearly all tests, and PGlite answers one query at a time.
  // On a deployed clinic one after the other: each test counts the money of its login.
  workers: LIVE_BASE_URL ? 1 : 3,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL, locale: 'en-IN', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chromium',
      testIgnore,
      use: laptop,
    },
    {
      name: 'webkit',
      testIgnore,
      use: phone,
    },
    {
      // A clinic nobody has set up yet, on a server of its own.
      name: 'setup',
      testMatch: SETUP_SPEC,
      use: { ...laptop, baseURL: SETUP_URL },
    },
    {
      // The public demo, with its front page and its sign-in without a password.
      name: 'demo',
      testMatch: DEMO_SPEC,
      use: { ...laptop, baseURL: DEMO_URL },
    },
    // A clinic where only the owner makes bills and takes payments; both share its server.
    {
      name: 'locked',
      testMatch: LOCKED_SPEC,
      use: { ...laptop, baseURL: LOCKED_URL },
    },
    {
      name: 'locked-phone',
      testMatch: LOCKED_SPEC,
      use: { ...phone, baseURL: LOCKED_URL },
    },
  ],
  webServer: LIVE_BASE_URL
    ? undefined
    : [
        server(
          baseURL,
          ['rm -rf .data/e2e', 'tsx scripts/migrate.ts', 'tsx scripts/seed-e2e.ts'],
          {
            DATABASE_URL,
            PGLITE_DIR: DATABASE_URL ? '' : '.data/e2e',
            DEMO_BANNER: '1',
          }
        ),
        server(SETUP_URL, ['rm -rf .data/e2e-setup', 'tsx scripts/migrate.ts'], {
          DATABASE_URL: '',
          PGLITE_DIR: '.data/e2e-setup',
          DEMO_BANNER: '',
          SETUP_CODE,
        }),
        server(
          DEMO_URL,
          ['rm -rf .data/e2e-demo', 'tsx scripts/migrate.ts', 'tsx scripts/seed-demo.ts'],
          {
            DATABASE_URL: '',
            PGLITE_DIR: '.data/e2e-demo',
            DEMO_BANNER: '1',
            DEMO_PUBLIC: '1',
            ...DEMO_PASSWORDS,
          }
        ),
        server(
          LOCKED_URL,
          [
            'rm -rf .data/e2e-locked',
            'tsx scripts/migrate.ts',
            'tsx scripts/seed-e2e.ts',
          ],
          {
            DATABASE_URL: '',
            PGLITE_DIR: '.data/e2e-locked',
            DEMO_BANNER: '',
            E2E_STAFF_BILLING: 'off',
            E2E_BILLS_FILE: LOCKED_BILLS_FILE,
          }
        ),
      ],
});
