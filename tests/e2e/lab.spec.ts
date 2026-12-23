import type { Page } from '@playwright/test';
import { expect, expectNoSidewaysScroll, test } from './fixtures';

test.use({ role: 'lab' });

/** Opens a new lab bill and registers this patient in it. */
async function startBill(page: Page, name: string) {
  await page.goto('/lab/bill/new');
  await expect(page.getByRole('combobox', { name: 'Patient' })).toBeFocused();
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByText('Female', { exact: true }).click();
  await dialog.getByLabel('Age in years').fill('41');
  await dialog.getByRole('button', { name: 'Register patient' }).click();
  await expect(dialog).toBeHidden();
}

test('a bill for two tests goes through the worklist', async ({ page, unique }) => {
  const name = unique('Lata');
  await startBill(page, name);

  // After the patient come the tests, found by typing.
  const box = page.getByLabel('Tests', { exact: true });
  await expect(box).toBeFocused();
  await box.fill('thy');
  await expect(page.getByRole('checkbox')).toHaveCount(1);
  await box.press('Enter');
  await expect(box).toHaveValue('');
  await page.getByRole('checkbox', { name: 'Complete blood count' }).check();
  await expect(
    page.getByRole('list', { name: 'Chosen tests' }).getByRole('listitem')
  ).toHaveText([/^Thyroid profile₹550/, /^Complete blood count₹300/]);
  await expect(page.getByLabel('Amount received')).toHaveValue('850');
  await page.getByLabel('Referred by').selectOption('Another doctor');
  await page.getByLabel("Doctor's name").fill('Dr A. Outside');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Save lab bill, ₹850' }).click();

  await expect(page.getByRole('heading', { name: /^Bill LAB\// })).toBeVisible();
  await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Dr A. Outside')).toBeVisible();

  await page.goto('/lab');
  await expectNoSidewaysScroll(page);
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('Thyroid profile, Complete blood count');
  await expect(row).toContainText('Waiting for sample');
  // Long texts are never right-aligned, and paper gets the table with its headings.
  const tests = row.getByRole('cell').nth(1);
  await expect(tests).toHaveCSS('text-align', 'left');
  const { width } = page.viewportSize()!;
  await page.setViewportSize({ width: 718, height: 1000 });
  await expect(tests).toHaveCSS('display', 'block');
  await page.emulateMedia({ media: 'print' });
  await expect(tests).toHaveCSS('display', 'table-cell');
  await expect(row.getByRole('cell').first()).toHaveCSS('display', 'table-cell');
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width, height: 852 });
  // A double click does one step, not two.
  await row.getByRole('button', { name: 'Mark sample taken' }).dblclick();
  await expect(row).toContainText('Waiting for report');
  await expect(page.getByText(`Sample taken for ${name}.`)).toBeVisible();
  await page.reload();
  await expect(row).toContainText('Waiting for report');
  await row.getByRole('button', { name: 'Mark report ready' }).click();
  await expect(row).toBeHidden();
  await expect(page.getByText(`Report ready for ${name}.`)).toBeVisible();

  await page.goto('/lab/bills');
  await expectNoSidewaysScroll(page);
  await expect(row).toContainText('Report ready');
  await expect(row).toContainText('₹850');
});

test('nothing is saved without a patient and a test', async ({ page }) => {
  await page.goto('/lab/bill/new');
  await page.getByRole('button', { name: 'Save lab bill' }).click();
  const patient = page.getByRole('combobox', { name: 'Patient' });
  await expect(patient).toHaveAccessibleDescription('Choose a patient.');
  await expect(patient).toBeFocused();
  await expect(page.getByLabel('Tests', { exact: true })).toHaveAccessibleDescription(
    'Choose at least one test.'
  );
});

test('more than the bill cannot be paid', async ({ page, unique }) => {
  await startBill(page, unique('Mira'));
  await page.getByRole('checkbox', { name: 'Urine routine' }).check();
  const amount = page.getByLabel('Amount received');
  await amount.fill('121');
  await page.getByRole('button', { name: 'Save lab bill' }).click();
  await expect(amount).toHaveAccessibleDescription(
    'Amount is more than the balance due (₹120).'
  );
  await amount.fill('20');
  await page.getByRole('button', { name: 'Save lab bill' }).click();
  await expect(page.getByText('Part paid', { exact: true })).toBeVisible();
});

test('tests of an admitted patient go on the IPD account', async ({ page }, {
  project,
}) => {
  const inPatient = `Ward Sample ${project.name}`;
  await page.goto('/lab/bill/new');
  await page.getByRole('combobox', { name: 'Patient' }).fill(inPatient);
  await page.getByRole('option', { name: inPatient }).click();
  await expect(page.getByText(/^This patient is admitted/)).toBeVisible();
  await page.getByRole('checkbox', { name: 'Blood sugar, fasting' }).check();
  await expect(page.getByLabel('Amount received')).toBeHidden();
  await page.getByText('Pay now', { exact: true }).click();
  await expect(page.getByLabel('Amount received')).toHaveValue('80');
  await page.getByText('Put on IPD account', { exact: true }).click();
  await page.getByRole('button', { name: 'Put ₹80 on IPD account' }).click();
  await expect(page.getByText('It is paid at discharge.')).toBeVisible();
});

test('a cancelled bill leaves the worklist', async ({ page, openAs, unique }) => {
  const name = unique('Nila');
  await startBill(page, name);
  await page.getByRole('checkbox', { name: 'Lipid profile' }).check();
  await page.getByRole('button', { name: 'Save lab bill' }).click();
  await expect(page.getByRole('heading', { name: /^Bill LAB\// })).toBeVisible();
  const address = page.url();
  await page.goto('/lab');
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toBeVisible();

  const owner = await openAs('owner');
  await owner.goto(address);
  await owner.getByRole('button', { name: 'Cancel bill' }).click();
  const dialog = owner.getByRole('dialog', { name: /^Cancel bill/ });
  await dialog.getByLabel('Reason').fill('Wrong patient');
  await dialog.getByRole('button', { name: 'Cancel this bill' }).click();
  await expect(owner.getByText('Reason: Wrong patient')).toBeVisible();

  // The lab's list is out of date: it says why nothing happened and catches up.
  await row.getByRole('button', { name: 'Mark sample taken' }).click();
  await expect(page.getByText('This bill was cancelled.')).toBeVisible();
  await expect(row).toBeHidden();
});
