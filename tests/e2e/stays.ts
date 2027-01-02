import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/** What the specs about a stay share. */

/** The amount next to a label in the money box, such as "Balance due". */
export const amountOf = (page: Page, label: string) =>
  page.locator(`main p:has(> span:text-is("${label}"))`).locator('span').last();

/** Registers someone on the "Admit patient" screen and ends on the new stay. */
export async function admit(page: Page, name: string) {
  await page.goto('/ipd/new');
  await page.getByRole('combobox', { name: 'Patient', exact: true }).fill(name);
  await expect(page.getByText(/^No patient found/)).toBeVisible();
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  // The name searched for is there already.
  await expect(dialog.getByRole('radio', { name: 'Male', exact: true })).toBeFocused();
  await dialog.getByText('Female', { exact: true }).click();
  await dialog.getByLabel('Age in years').fill('61');
  await dialog.getByRole('button', { name: 'Register patient' }).click();
  await expect(dialog).toBeHidden();
  await page.getByLabel('Doctor').selectOption({ label: 'Dr Test Two, Paediatrics' });
  await page.getByLabel('Room or bed').fill('Room 5');
  await page.getByRole('button', { name: 'Admit patient' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

/** From the price list, in the form for the next charge. */
export async function addCharge(page: Page, service: RegExp, qty = '1') {
  const services = page.getByLabel('Service');
  const option = services.locator('option').filter({ hasText: service });
  await services.selectOption((await option.getAttribute('value'))!);
  await page.getByLabel('Quantity').fill(qty);
  await page.getByLabel('Quantity').press('Enter');
  await expect(page.getByText(/^Added: /)).toBeVisible();
}
