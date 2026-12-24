import type { Locator, Page } from '@playwright/test';
import { expect, test, USERS } from './fixtures';
import { openPath } from './screens';

test.use({ role: 'front_desk' });

/** A slow connection: the page is there, its scripts come when the result is called. */
async function holdScripts(page: Page): Promise<() => void> {
  const { promise: isReleased, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/_next/static/**/*.js*', async (route) => {
    await isReleased;
    await route.continue();
  });
  return release;
}

test('what is typed before the scripts have loaded is kept', async ({ page, unique }) => {
  const name = unique('Early');
  const loadScripts = await holdScripts(page);
  await page.goto('/patients/new', { waitUntil: 'commit' });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByText('Female', { exact: true }).click();
  await page.getByLabel('Age in years').fill('52');
  // Sending it now would only load the page again, empty.
  const register = page.getByRole('button', { name: 'Register patient' });
  await expect(register).toBeDisabled();

  loadScripts();
  await expect(register).toBeEnabled();
  // The first change after loading draws every box again.
  await page.getByLabel('Phone number').fill('98');
  await page.getByLabel('Phone number').fill('');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
  await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();
  await expect(page.getByLabel('Age in years')).toHaveValue('52');
  await register.click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText(/^[A-Z]+-\d{6}, 52 y, Female$/)).toBeVisible();
});

test('a list and a search are kept too', async ({ page }) => {
  const loadScripts = await holdScripts(page);
  await page.goto('/ipd/new', { waitUntil: 'commit' });
  await page.getByLabel('Doctor', { exact: true }).selectOption({ index: 2 });
  await page.getByRole('combobox', { name: 'Patient' }).fill('Asha Example');
  loadScripts();
  await page.getByRole('option', { name: /Asha Example/ }).click();
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText('Asha');
  await expect(page.getByLabel('Doctor', { exact: true })).not.toHaveValue('');
});

test('signing in works with the username typed early', async ({ openAs }) => {
  const page = await openAs(null);
  const loadScripts = await holdScripts(page);
  await page.goto('/login', { waitUntil: 'commit' });
  await page.getByLabel('Username').fill(USERS.front_desk.username);
  loadScripts();
  await page.getByLabel('Password', { exact: true }).fill(USERS.front_desk.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
});

test('Enter before the search has answered picks the one result', async ({ page }) => {
  await page.route('**/api/patients/search*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await page.goto('/ipd/new');
  await expect(page.getByRole('button', { name: 'Admit patient' })).toBeEnabled();
  const box = page.getByRole('combobox', { name: 'Patient' });
  await box.fill('9800000002');
  await box.press('Enter');
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText('Ravi Sample');
});

test('a day chosen in the calendar is shown at once, a typed one after Enter', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto('/reports/day-end');
  const day = page.getByLabel('Date', { exact: true });
  // As the calendar does it: a new value without a key.
  await expect(async () => {
    await day.fill('2026-03-04');
    await expect(page).toHaveURL(/date=2026-03-04/, { timeout: 2000 });
  }).toPass();
  await expect(page.getByRole('main')).toContainText('4 Mar 2026');

  await day.press('5');
  await day.fill('2026-03-05');
  await day.fill('2026-03-06');
  await day.press('Enter');
  await expect(page).toHaveURL(/date=2026-03-06/);
  await expect(page.getByRole('main')).toContainText('6 Mar 2026');
  await expect(day).toHaveValue('2026-03-06');
  expect(asked.filter((url) => url.includes('2026-03-05'))).toEqual([]);
});

test('on a phone "Show" is there only for a day that was typed', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/lab/bills');
  const from = page.getByLabel('From');
  const show = page.getByRole('button', { name: 'Show' });
  await expect(from).toBeVisible();
  await expect(show).toBeHidden();
  await expect(async () => {
    await from.press('5');
    await from.fill('2026-03-05');
    await expect(show).toBeVisible({ timeout: 2000 });
  }).toPass();
  await show.click();
  await expect(page).toHaveURL(/from=2026-03-05/);
  await expect(show).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(show).toBeVisible();
});

test('the choices of sex are side by side on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const places = (within: Locator) =>
    within.locator('label').evaluateAll((labels) =>
      labels.map((label) => {
        const text = label.querySelector('span span')!;
        return {
          top: label.getBoundingClientRect().top,
          isOneLine: text.getBoundingClientRect().height < 30,
        };
      })
    );
  const expectOneRow = async (within: Locator) => {
    const all = await places(within);
    expect(all).toEqual(Array(3).fill({ top: all[0]!.top, isOneLine: true }));
  };
  await openPath(page, '/patients/new');
  await expectOneRow(page.getByRole('radiogroup', { name: 'Sex' }));
  await page.goto('/ipd/new');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  await expectOneRow(page.getByRole('dialog').getByRole('radiogroup', { name: 'Sex' }));
});

test('the fixed main button never covers the field with the focus', async ({
  openAs,
}) => {
  const page = await openAs('owner');
  await page.goto('/settings/clinic');
  await page.getByLabel('Clinic name').focus();
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    await expect
      .poll(() =>
        page.evaluate(() => {
          const field = document.activeElement!;
          const { top, bottom, left } = field.getBoundingClientRect();
          return [top, bottom].every((y) =>
            field.contains(
              document.elementFromPoint(left + 9, (y + (top + bottom) / 2) / 2)
            )
          );
        })
      )
      .toBe(true);
  }
});
