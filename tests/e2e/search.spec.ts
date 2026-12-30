import type { Page } from '@playwright/test';
import { expect, main, test } from './fixtures';

test.use({ role: 'front_desk' });

const boxOf = (page: Page) => page.getByRole('combobox', { name: 'Find a patient' });
const optionsOf = (page: Page) =>
  page.getByRole('listbox', { name: 'Patients found' }).getByRole('option');

test('a patient is found by keyboard from any screen', async ({ page }) => {
  await page.goto('/ipd');
  const box = boxOf(page);
  await box.pressSequentially('Asha Example');
  const options = optionsOf(page);
  await expect(options).toHaveCount(2);
  await expect(options.first()).toContainText('9800000001');
  // The only patient is marked by itself.
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await box.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await box.press('ArrowDown');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/patients\/\d+$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Asha Example' })
  ).toBeVisible();
  await expect(box).toHaveValue('');
});

test('Escape closes the list, and Enter without a mark shows all that match', async ({
  page,
}) => {
  await page.goto('/opd');
  const box = boxOf(page);
  await box.fill('Example');
  await expect(optionsOf(page).first()).toBeVisible();
  await box.press('Escape');
  await expect(optionsOf(page)).toHaveCount(0);
  await expect(box).toHaveValue('Example');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/patients\?q=Example$/);
  await expect(main(page).getByRole('link', { name: 'Asha Example' })).toBeVisible();
  // Still there, to correct a typo.
  await expect(box).toHaveValue('Example');
});

test('someone new is registered with the name that was typed', async ({
  page,
  unique,
}) => {
  const name = unique('Zubin');
  await page.goto('/');
  await boxOf(page).fill(name);
  await expect(page.getByText('No patient found.')).toBeVisible();
  await optionsOf(page)
    .filter({ hasText: `Register “${name}”` })
    .click();
  await expect(page).toHaveURL(/\/patients\/new\?q=/);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
});

test('without an answer the search says so and keeps what was typed', async ({
  page,
}) => {
  await page.goto('/');
  await page.route('**/api/patients/search', (route) => route.abort());
  await boxOf(page).fill('Asha');
  await expect(page.getByText('Search failed. Check the internet.')).toBeVisible();
  await expect(boxOf(page)).toHaveValue('Asha');
  await expect(optionsOf(page)).toHaveCount(0);
});

test('what a patient owes stands beside the name, for the front desk only', async ({
  page,
  openAs,
}, { project }) => {
  const name = `Billing Sample ${project.name}`;
  await page.goto('/');
  await boxOf(page).fill(name);
  await expect(optionsOf(page).first()).toContainText(/₹[\d,]+ due/);

  const pharmacy = await openAs('pharmacy');
  await pharmacy.goto('/');
  await boxOf(pharmacy).fill(name);
  await expect(optionsOf(pharmacy).first()).toContainText(name);
  await expect(optionsOf(pharmacy).first()).not.toContainText('due');
});

test('a doctor has no search', async ({ openAs }) => {
  const page = await openAs('doctor');
  await page.goto('/');
  await expect(main(page)).toBeVisible();
  await expect(boxOf(page)).toHaveCount(0);
});
