import { readFileSync } from 'node:fs';
import {
  test as base,
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
} from '@playwright/test';
import type { Role } from '../../src/auth/permissions';
import { searchFor } from './screens';
import { type Project, SEEDED_BILLS_FILE, type SeededBills, USERS } from './seed-data';

export { expect } from '@playwright/test';
export { expectNoSidewaysScroll } from './checks';
export { EXPIRED_TOKEN, USERS } from './seed-data';

type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;
/** Said out loud: a new context otherwise inherits the session of the test it is in. */
const SIGNED_OUT: StorageState = { cookies: [], origins: [] };
type Fixtures = {
  /** Who `page` is signed in as: `test.use({ role: 'lab' })`. `null` is nobody. */
  role: Role | null;
  /** Another browser window, signed in as someone else, or as nobody. */
  openAs: (role: Role | null) => Promise<Page>;
  /** Makes a name that no other test or browser uses. */
  unique: (name: string) => string;
  seeded: SeededBills;
  /** Always on: fails a test when the browser reports an error, such as a blocked script. */
  noConsoleErrors: void;
};
type WorkerFixtures = { sessionOf: (role: Role) => Promise<StorageState> };

/**
 * `test` for every spec. A worker signs in once per role and shares that session, so a
 * test that signs out or changes a password must `signIn` for itself first.
 */
export const test = base.extend<Fixtures, WorkerFixtures>({
  role: [null, { option: true }],

  sessionOf: [
    async ({ browser }, provide, { project }) => {
      const sessions = new Map<Role, Promise<StorageState>>();
      await provide((role) => {
        const session =
          sessions.get(role) ?? makeSession(browser, role, project.use.baseURL!);
        sessions.set(role, session);
        return session;
      });
    },
    { scope: 'worker' },
  ],

  storageState: async ({ role, sessionOf }, provide) => {
    await provide(role ? await sessionOf(role) : undefined);
  },

  openAs: async ({ browser, sessionOf }, provide, { project }) => {
    const { viewport, isMobile, hasTouch, userAgent, baseURL, locale } = project.use;
    const device = { viewport, isMobile, hasTouch, userAgent, baseURL, locale };
    const contexts: BrowserContext[] = [];
    await provide(async (role) => {
      const storageState = role ? await sessionOf(role) : SIGNED_OUT;
      const context = await browser.newContext({ ...device, storageState });
      contexts.push(context);
      return context.newPage();
    });
    for (const context of contexts) await context.close();
  },

  unique: async ({}, provide, { project }) => {
    await provide((name) => `${name} ${project.name} ${randomLetters()}`);
  },

  seeded: async ({}, provide, { project }) => {
    const bills = JSON.parse(readFileSync(SEEDED_BILLS_FILE, 'utf8'));
    await provide(bills[project.name as Project]);
  },

  noConsoleErrors: [
    async ({ page }, provide) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        // A refused or missing address is often what the test is about.
        const isResponse = message.text().startsWith('Failed to load resource');
        if (message.type() === 'error' && !isResponse) errors.push(message.text());
      });
      await provide();
      // An answer that `updateApp` is still waiting for would fail the run after the test.
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

/** Through the login page, like a person. Ends on the home screen. */
export async function signIn(page: Page, role: Role): Promise<void> {
  // A deployed clinic has other logins than the seed.
  const {
    [`E2E_USER_${role.toUpperCase()}`]: username = USERS[role].username,
    [`E2E_PW_${role.toUpperCase()}`]: password = USERS[role].password,
  } = process.env;
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Checking a password takes a while on purpose, and several workers do it at once.
  await expect(homeTitle(page)).toBeVisible({ timeout: 15_000 });
}

/** "Good morning, Meera": what the home screen starts with. */
export const HOME_TITLE = /^Good (morning|afternoon|evening), /;
export const homeTitle = (page: Page): Locator =>
  page.getByRole('heading', { name: HOME_TITLE, level: 1 });

/** The card with this heading. */
export const cardOf = (page: Page, name: string): Locator =>
  main(page)
    .locator('[data-card]')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });

/** In the window with a new login, or with a new password for one. */
export function temporaryPassword(dialog: Locator): Promise<string> {
  const step = dialog.getByRole('listitem').filter({ hasText: 'Temporary password' });
  return step.locator('strong').innerText();
}

/** From here on every answer to this page says that it comes from a newer version. */
export async function updateApp(page: Page): Promise<void> {
  await page.route('**/*', async (route) => {
    const sent = route.request().headers();
    if (!sent['next-action'] && !sent['rsc']) return route.fallback();
    const response = await route.fetch();
    const headers = { ...response.headers(), 'x-nextjs-deployment-id': 'newer' };
    await route.fulfill({ response, headers });
  });
}

/** What the page itself shows, without the menu and the header around it. */
export function main(page: Page): Locator {
  return page.getByRole('main');
}

/** The main menu, which on a small screen has to be opened first. */
export async function openMenu(page: Page): Promise<Locator> {
  const button = page.getByRole('button', { name: 'Menu', exact: true });
  if (await button.isVisible()) await button.click();
  return page.getByRole('navigation', { name: 'Main menu' });
}

/**
 * Presses Alt+N on the form it opens, with something typed in it: first by a slip, which
 * changes nothing, then to start again for the next person.
 */
export async function startAgain(page: Page): Promise<void> {
  const question = page.getByRole('dialog', { name: 'Start again?' });
  const address = page.url();
  await page.keyboard.press('Alt+n');
  await expect(question).toContainText('What you typed is lost.');
  await question.getByRole('button', { name: 'Go back' }).click();
  await expect(question).toBeHidden();
  expect(page.url()).toBe(address);
  await page.keyboard.press('Alt+n');
  await question.getByRole('button', { name: 'Start again' }).click();
  await expect(question).toBeHidden();
}

/**
 * Before leaving a form in which a patient was just chosen: it asks the server about them,
 * and WebKit reports "Load failed" for a page that is left meanwhile. `networkidle` knows
 * only the first load of a page.
 */
export async function patientIsChecked(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'One moment…' })).toHaveCount(0);
  await page.waitForLoadState('networkidle');
}

/** Opens a patient's page and there this job, such as "Admit". */
export async function startFor(page: Page, patient: string, job: string): Promise<void> {
  await patientIsChecked(page);
  await searchFor(page, patient);
  await main(page).getByRole('link', { name: patient }).click();
  await expect(page.getByRole('heading', { level: 1, name: patient })).toBeVisible();
  await main(page).getByRole('link', { name: job, exact: true }).click();
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText(patient);
}

async function makeSession(browser: Browser, role: Role, baseURL: string) {
  const context = await browser.newContext({ baseURL, storageState: SIGNED_OUT });
  await signIn(await context.newPage(), role);
  const state = await context.storageState();
  await context.close();
  return state;
}

/** Letters only: a search for digits looks for a phone number. */
function randomLetters(): string {
  const letter = () => String.fromCharCode(97 + Math.floor(Math.random() * 26));
  return Array.from({ length: 6 }, letter).join('');
}
