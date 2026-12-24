import type { Page } from '@playwright/test';
import { expect, expectNoSidewaysScroll, test } from './fixtures';

// Other tests make bills at the same time, so no test here changes a GST number, a
// seeded price or a seeded doctor.
test.use({ role: 'owner' });

/** One row of a list or table, by a name in it. */
const rowOf = (page: Page, name: string) =>
  page.getByRole('main').locator('li, tr').filter({ hasText: name });

test('the owner adds a doctor with sittings, and the desk can choose them', async ({
  page,
  openAs,
  unique,
}) => {
  const name = unique('Dr New');
  await page.goto('/settings/doctors');
  await page.getByRole('button', { name: 'Add doctor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add doctor' });
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await dialog.getByRole('button', { name: 'Save and add sittings' }).click();
  await expect(dialog.getByLabel('Name')).toHaveAccessibleDescription(
    /Enter the doctor's name\./
  );
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByLabel('Speciality').fill('ENT');
  await dialog.getByLabel('New visit fee').fill('600');
  await dialog.getByLabel("Doctor's share").fill('62.5');
  await dialog.getByLabel("Doctor's share").press('Enter');

  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  const save = page.getByRole('button', { name: 'Save sitting' });
  await save.click();
  await expect(page.getByText('Choose at least one day.')).toBeVisible();
  for (const day of ['Monday', 'Wednesday', 'Sunday']) {
    await page.getByRole('checkbox', { name: day }).check();
  }
  await page.getByLabel('To', { exact: true }).fill('09:00');
  await save.click();
  await expect(page.getByLabel('To', { exact: true })).toHaveAccessibleDescription(
    'The end must be later than the start.'
  );
  await page.getByLabel('To', { exact: true }).fill('12:30');
  await save.click();
  await expect(rowOf(page, 'Wednesday')).toContainText('10:00 am to 12:30 pm');
  await expect(rowOf(page, 'Sunday')).toContainText('Up to 20 patients');
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: 'Add sitting' }).click();
  await page.getByRole('checkbox', { name: 'Monday' }).check();
  await save.click();
  await expect(page.getByLabel('From')).toHaveAccessibleDescription(
    'This overlaps the Monday sitting that is already there.'
  );
  await page.getByRole('button', { name: 'Go back' }).click();

  await page.getByRole('button', { name: /^Change Sunday/ }).click();
  await page.getByLabel('Most patients').fill('5');
  await save.click();
  await expect(rowOf(page, 'Sunday')).toContainText('Up to 5 patients');
  await page.getByRole('button', { name: /^Change Wednesday/ }).click();
  await page.getByRole('button', { name: 'Remove sitting' }).click();
  await page
    .getByRole('dialog', { name: 'Remove the Wednesday sitting?' })
    .getByRole('button', { name: 'Remove sitting' })
    .click();
  await expect(rowOf(page, 'Wednesday')).toBeHidden();

  await page.goto('/settings/doctors');
  await expect(rowOf(page, name)).toContainText('62.5%');
  await expect(rowOf(page, name)).toContainText('Mon, Sun');
  await expectNoSidewaysScroll(page);

  const desk = await openAs('front_desk');
  await desk.goto('/opd/new');
  await expect(desk.getByRole('main')).toContainText(name);

  await rowOf(page, name).getByRole('link').click();
  // What takes something away is the last thing on the page.
  const remove = page.getByRole('button', { name: 'Remove doctor' });
  const saveDetails = page.getByRole('button', { name: 'Save details' });
  expect((await remove.boundingBox())!.y).toBeGreaterThan(
    (await saveDetails.boundingBox())!.y
  );
  await remove.click();
  await page
    .getByRole('dialog', { name: `Remove ${name}?` })
    .getByRole('button', { name: 'Remove doctor' })
    .click();
  await expect(page.getByRole('button', { name: 'Put doctor back' })).toBeVisible();
  await desk.reload();
  await expect(desk.getByRole('main')).toContainText('Dr Test One');
  await expect(desk.getByRole('main')).not.toContainText(name);
});

test("a doctor's fee is changed on the doctor's page", async ({ page, unique }) => {
  const name = unique('Dr Fee');
  await page.goto('/settings/doctors');
  await page.getByRole('button', { name: 'Add doctor' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Speciality').fill('ENT');
  await page.getByLabel('New visit fee').fill('600');
  await page.getByLabel("Doctor's share").fill('70');
  await page.getByRole('button', { name: 'Save and add sittings' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  await page.getByLabel("Doctor's share").fill('101');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByLabel("Doctor's share")).toHaveAccessibleDescription(
    'Enter a share from 0 to 100.'
  );
  await page.getByLabel("Doctor's share").fill('75');
  await page.getByLabel('New visit fee').fill('650');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('New visit fee')).toHaveValue('650');
  await expect(page.getByLabel("Doctor's share")).toHaveValue('75');
});

test('a price list is filled with the keyboard and changed in place', async ({
  page,
  unique,
}) => {
  const first = unique('Biopsy');
  const second = unique('Culture');
  await page.goto('/settings/services');
  await page.getByRole('link', { name: 'Lab tests' }).click();
  await expect(rowOf(page, 'Lipid profile')).toContainText('₹600');
  const name = page.getByLabel('Name');
  const price = page.getByLabel('Price (₹)');
  await name.fill(first);
  await price.fill('850');
  await price.press('Enter');
  await expect(rowOf(page, first)).toContainText('₹850');
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('');

  await name.fill(first.toUpperCase());
  await price.fill('1');
  await price.press('Enter');
  await expect(name).toHaveAccessibleDescription('This is already on the list.');
  await name.fill(second);
  await price.press('Enter');
  await expect(rowOf(page, second)).toContainText('₹1');

  await page.getByRole('button', { name: `Change ${second}` }).click();
  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Go back' });
  await row.getByLabel('Price (₹)').fill('425.50');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(rowOf(page, second)).toContainText('₹425.50');

  await page.getByRole('button', { name: `Change ${first}` }).click();
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect(
    rowOf(page, first).getByRole('button', { name: 'Put back' })
  ).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('new staff must choose their own password at the first sign-in', async ({
  page,
  openAs,
  unique,
}) => {
  const fullName = unique('Meera');
  const username = `u${fullName.slice(-6)}`;
  await page.goto('/settings/staff');
  await page.getByRole('button', { name: 'Add staff' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Full name').fill(fullName);
  await expect(dialog.getByLabel('Username')).toHaveValue('meera');
  await dialog.getByLabel('Username').fill('front1');
  await dialog.getByRole('button', { name: 'Add staff' }).click();
  await expect(dialog.getByLabel('Username')).toHaveAccessibleDescription(
    /This username is already taken\./
  );
  await dialog.getByLabel('Username').fill(username);
  await dialog.getByText('Lab: lab bills').click();
  await dialog.getByRole('button', { name: 'Add staff' }).click();
  await expect(dialog.getByRole('heading', { name: 'Login is ready' })).toBeVisible();
  const password = await dialog.locator('dd').last().innerText();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, fullName)).toContainText('Never');

  const staff = await openAs(null);
  const signIn = async (typed: string) => {
    await staff.goto('/login');
    await staff.getByLabel('Username').fill(username);
    await staff.getByLabel('Password', { exact: true }).fill(typed);
    await staff.getByRole('button', { name: 'Sign in' }).click();
  };
  await signIn(password);
  await expect(staff).toHaveURL(/\/choose-password$/);
  await staff.goto('/lab');
  await expect(staff).toHaveURL(/\/choose-password$/);
  await staff.getByLabel('Current password', { exact: true }).fill(password);
  await staff.getByLabel('New password', { exact: true }).fill('my own secret 1');
  await staff.getByLabel('New password again', { exact: true }).fill('my own secret 1');
  await staff.getByRole('button', { name: 'Save new password' }).click();
  await expect(staff.getByRole('link', { name: /New lab bill/ })).toBeVisible();

  // Another desk, a new password, and no more access: each works at once.
  await page.getByRole('button', { name: fullName }).click();
  await dialog.getByText('Pharmacy: medicine sales').click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await staff.goto('/');
  await expect(staff.getByRole('link', { name: /New sale/ })).toBeVisible();

  await page.getByRole('button', { name: fullName }).click();
  await dialog.getByRole('button', { name: 'Make a new password' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'New password is ready' })
  ).toBeVisible();
  const second = await dialog.locator('dd').last().innerText();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await staff.goto('/');
  await expect(staff).toHaveURL(/\/login/);
  await signIn(second);
  await expect(staff).toHaveURL(/\/choose-password$/);

  await page.getByRole('button', { name: fullName }).click();
  await dialog.getByRole('button', { name: 'Remove access' }).click();
  await page
    .getByRole('dialog', { name: `Remove access for ${fullName}?` })
    .getByRole('button', { name: 'Remove access' })
    .click();
  await expect(rowOf(page, fullName).getByRole('cell').first()).toContainText(
    'No access'
  );
  await signIn(second);
  await expect(staff.getByText('Wrong username or password.')).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('clinic details are checked and saved', async ({ page }) => {
  await page.goto('/settings/clinic');
  const gstin = page.getByLabel('Pharmacy GST number');
  await gstin.fill('27AAPFU0939F1Z');
  await page.getByRole('button', { name: 'Save clinic details' }).click();
  await expect(gstin).toHaveAccessibleDescription(/A GST number has 15 letters/);
  await expect(gstin).toBeFocused();
  await gstin.fill('');
  await page.getByLabel('Drug licence number').fill('MH-PZ-123456');
  await page.getByRole('button', { name: 'Save clinic details' }).click();
  await expect(page.getByText('Saved.')).toBeInViewport();
  await page.reload();
  await expect(page.getByLabel('Drug licence number')).toHaveValue('MH-PZ-123456');
  await expectNoSidewaysScroll(page);
});

test('the tabs lead to every part of the settings', async ({ page }) => {
  await page.goto('/settings/clinic');
  const tabs = page.getByRole('navigation', { name: 'Settings' });
  for (const [tab, title] of [
    ['Doctors', 'Doctors'],
    ['Price lists', 'Price lists'],
    ['Staff', 'Staff logins'],
    ['Clinic', 'Clinic details'],
  ] as const) {
    await tabs.getByRole('link', { name: tab }).click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(tabs.locator('[aria-current=page]')).toHaveText(tab);
  }
  await page.goto('/settings/doctors');
  await page.getByRole('link', { name: 'Dr Test One' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Dr Test One' })
  ).toBeVisible();
  await expect(tabs.locator('[aria-current=page]')).toHaveText('Doctors');
});

test('nobody but the owner opens the settings', async ({ openAs }) => {
  for (const role of ['front_desk', 'pharmacy', 'lab'] as const) {
    const page = await openAs(role);
    await page.goto('/settings/staff');
    await expect(page.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
    await page.goto('/settings/clinic');
    await expect(page.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
  }
});
