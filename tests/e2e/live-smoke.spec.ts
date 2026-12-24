import type { Page } from '@playwright/test';
import { expect, main, test } from './fixtures';

/*
 * The main job from end to end, and the locks on the doors. It relies on no particular
 * data, so it also runs against a deployed clinic that is not in use yet:
 * `LIVE_BASE_URL=https://... E2E_USER_OWNER=... E2E_PW_OWNER=... npx playwright test
 * live-smoke`, with a login for each role it uses (FRONT_DESK and PHARMACY).
 */

/** Tries the doctors who sit today until one has a place left. */
async function chooseFreeDoctor(page: Page) {
  const isPhone = await page.getByRole('combobox', { name: 'Doctor' }).isVisible();
  const choices = isPhone
    ? page.getByRole('combobox', { name: 'Doctor' }).locator('option:not([disabled])')
    : page.getByRole('radiogroup', { name: 'Doctor' }).locator('label');
  for (const choice of await choices.all()) {
    if (/(not today|away)$/.test((await choice.textContent())!)) continue;
    if (isPhone) {
      const value = await choice.getAttribute('value');
      await page.getByRole('combobox', { name: 'Doctor' }).selectOption(value);
    } else {
      await choice.click();
    }
    await expect(page.getByRole('radiogroup', { name: 'Sitting' })).toBeVisible();
    if (await page.getByText(/^Token \d+$/).isVisible()) return;
  }
  throw new Error('No doctor has a place left today');
}

test('register, book, collect the fee, print and share', async ({
  openAs,
  unique,
  baseURL,
}) => {
  test.slow();
  const page = await openAs('front_desk');
  const name = unique('Smoke Example');
  await page.goto('/patients/new');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByText('Female', { exact: true }).click();
  await page.getByLabel('Age in years').fill('34');
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText(/^[A-Z]+-\d{6}, 34 y, Female$/)).toBeVisible();

  await main(page).getByRole('link', { name: 'New visit' }).click();
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText(name);
  await chooseFreeDoctor(page);
  await expect(page.getByRole('radio', { name: 'Cash' })).toBeChecked();
  await page.getByRole('button', { name: 'Book and collect fee' }).click();
  await expect(page.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
  await expect(page.getByText('Paid', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Copy link' }).click();
  const link = page.getByLabel('Link to this receipt');
  await expect(link).toHaveValue(/\/r\/[\w-]{43}$/);
  const url = await link.inputValue();
  expect(new URL(url).origin).toBe(new URL(baseURL!).origin);

  await page.getByRole('link', { name: 'Print' }).click();
  const paper = page.getByRole('article');
  await expect(paper).toContainText('Bill cum Receipt');
  await expect(paper).toContainText('Paid by Cash');
  await expect(paper).toContainText(/Rupees Only/);

  const stranger = await openAs(null);
  await stranger.goto(url);
  await expect(stranger.getByRole('article')).toContainText(name);
  await expect(stranger.getByRole('article')).toContainText('Paid by Cash');
});

test('the pharmacy may not open the staff list', async ({ openAs }) => {
  const page = await openAs('pharmacy');
  await page.goto('/settings/staff');
  await expect(page.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
});

test('a wrong login is refused', async ({ page }) => {
  await page.goto('/login');
  // Nobody's name: wrong passwords for a real one would lock that person out.
  await page.getByLabel('Username').fill('nobody.smoke');
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Wrong username or password.')).toBeVisible();
  await page.goto('/patients');
  await expect(page).toHaveURL(/\/login/);
});

test('a made-up receipt link does not exist', async ({ page }) => {
  const response = await page.goto(`/r/${'made-up-'.repeat(5)}xyz`);
  expect(response!.status()).toBe(404);
  await expect(page.getByText('This link does not work.')).toBeVisible();
});
