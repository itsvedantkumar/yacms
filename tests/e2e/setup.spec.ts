import type { Page } from '@playwright/test';
import { expect, homeTitle, main, openMenu, test } from './fixtures';
import { openScreen, SETUP_SCREENS } from './screens';
import { SETUP_CODE } from './seed-data';
import { expectGoodScreen } from './shoot';

/*
 * A clinic from its first visit on, against a server of its own whose database has no
 * login. The tests build on each other, because the setup can be done only once.
 */
test.describe.configure({ mode: 'serial' });

const CLINIC = 'Sunrise Clinic';
const PASSWORD = 'a-long-first-password';

async function fill(page: Page) {
  await page.getByLabel('Setup code').fill(SETUP_CODE);
  await page.getByLabel('Clinic name').fill(CLINIC);
  await page.getByLabel('Your name').fill('Asha Rao');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
}

async function submit(page: Page) {
  await page.getByRole('button', { name: 'Set up the clinic' }).click();
}

async function expectHome(page: Page) {
  // Hashing the password takes a while on purpose.
  await expect(homeTitle(page)).toBeVisible({ timeout: 15_000 });
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Username').fill('owner');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expectHome(page);
}

test('a new site leads to the setup page, and the public addresses work', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Set up your clinic');
  await expectGoodScreen(page, 'setup');

  for (const [address, status] of [
    ['/api/health', 200],
    ['/robots.txt', 200],
    ['/style-guide', 200],
    ['/r/made-up', 404],
  ] as const) {
    expect((await page.request.get(address)).status(), address).toBe(status);
  }
});

test('the pharmacy is named after the clinic until another name is typed', async ({
  page,
}) => {
  await page.goto('/setup');
  const pharmacy = page.getByLabel('Pharmacy name');
  await page.getByLabel('Clinic name').fill('Asha');
  await expect(pharmacy).toHaveValue('Asha Pharmacy');
  await pharmacy.fill('City Medicals');
  await page.getByLabel('Clinic name').fill('Asha Clinic');
  await expect(pharmacy).toHaveValue('City Medicals');

  await page.getByLabel('Patient ID letters').fill('ac');
  await expect(page.getByText('Starts every patient ID: AC-000001')).toBeVisible();
});

test('a wrong code is refused, says nothing else and makes nothing', async ({ page }) => {
  await page.goto('/setup');
  await page.getByLabel('Setup code').fill('not-the-setup-code');
  await submit(page);
  // The first is at the field. The one above the button hides while a field has its own.
  await expect(page.getByText('That is not the setup code.').first()).toBeVisible();
  await expect(page.getByLabel('Setup code')).toBeFocused();
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(1);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/setup$/);
});

test('with the right code every empty field is marked', async ({ page }) => {
  await page.goto('/setup');
  await page.getByLabel('Setup code').fill(SETUP_CODE);
  await submit(page);
  await expect(page.getByText('Enter the name of the clinic.')).toBeVisible();
  await expect(page.getByText('Choose a password.')).toBeVisible();
  await expect(page.getByLabel('Clinic name')).toBeFocused();
  await expect(page.getByLabel('Setup code')).toHaveValue(SETUP_CODE);
  await expectGoodScreen(page, 'setup-errors');
});

test('the right code makes the owner, and a page left open is then refused', async ({
  page,
  openAs,
}) => {
  const leftOpen = await openAs(null);
  await leftOpen.goto('/setup');
  await fill(leftOpen);

  await page.goto('/setup');
  await fill(page);
  await submit(page);
  await expectHome(page);
  await expect(
    main(page).getByRole('heading', { name: 'Getting started' })
  ).toBeVisible();
  await openMenu(page);
  await expect(page.getByText(CLINIC).filter({ visible: true }).first()).toBeVisible();

  await submit(leftOpen);
  await expect(leftOpen.getByText('This clinic is already set up.')).toBeVisible();
  await leftOpen.goto('/setup');
  await expect(leftOpen).toHaveURL(/\/login$/);
  await expect(leftOpen.getByText(CLINIC)).toBeVisible();
  await expect(leftOpen).toHaveTitle(`Sign in | ${CLINIC}`);
});

test('the owner signs in with the new login, and out again', async ({ page }) => {
  await signIn(page);
  await (await openMenu(page)).getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

// Here, because in the clinic of the other specs it would stop the desks they work at.
test('only the owner takes the money once the question is answered', async ({ page }) => {
  await signIn(page);
  await page.goto('/settings/staff');
  const box = page.getByRole('checkbox', { name: /^Only the owner makes bills/ });
  await expect(box).not.toBeChecked();
  await expect(main(page).getByText('Staff may bill')).toBeVisible();

  await box.click();
  const stop = page.getByRole('dialog', { name: 'Stop staff from making bills?' });
  await stop.getByRole('button', { name: 'Go back' }).click();
  await page.reload();
  await expect(box).not.toBeChecked();

  await box.click();
  await stop.getByRole('button', { name: 'Only the owner from now on' }).click();
  await expect(stop).toBeHidden();
  await expect(box).toBeChecked();
  await expect(main(page).getByText('Only the owner bills')).toBeVisible();
  await expectGoodScreen(page, 'settings-staff-locked');
  await page.reload();
  await expect(box).toBeChecked();

  await box.click();
  const allow = page.getByRole('dialog', { name: 'Let staff make bills again?' });
  await allow.getByRole('button', { name: 'Let staff make bills' }).click();
  await expect(box).not.toBeChecked();
  await page.goto('/reports/audit');
  for (const who of ['only the owner', 'the staff']) {
    const entry = `Let ${who} make bills and take payments in OPD, lab and pharmacy`;
    await expect(main(page).getByText(entry)).toBeVisible();
  }
});

for (const screen of SETUP_SCREENS.filter(({ role }) => role)) {
  test(`${screen.name} works for a clinic without any records`, async ({ page }) => {
    await signIn(page);
    await openScreen(page, screen);
    await expectGoodScreen(page, screen.name);
  });
}
