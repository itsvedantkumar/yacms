import type { Page } from '@playwright/test';
import { expectAccessible, expectOnScale } from './checks';
import {
  expect,
  expectNoSidewaysScroll,
  homeTitle,
  temporaryPassword,
  test,
  updateApp,
} from './fixtures';

// Other tests make bills at the same time, so no test here changes a GST number, a
// seeded price or a seeded doctor.
test.use({ role: 'owner' });

/** One row of a list or table, by a name in it. */
const rowOf = (page: Page, name: string) =>
  page.getByRole('main').locator('li, tr').filter({ hasText: name });

async function addDoctor(page: Page, name: string) {
  await page.goto('/settings/doctors');
  await page.getByRole('button', { name: 'Add doctor' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Speciality').fill('ENT');
  await page.getByLabel('New visit fee').fill('600');
  await page.getByLabel("Doctor's share").fill('70');
  await page.getByRole('button', { name: 'Save and add sittings' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/** Opens the window to add this person; the username is `letter` and the end of the name. */
async function startLogin(page: Page, fullName: string, letter: string) {
  await page.goto('/settings/staff');
  await page.getByRole('button', { name: 'Add staff' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Full name').fill(fullName);
  await dialog.getByLabel('Username').fill(`${letter}${fullName.slice(-6)}`);
  return { dialog, add: dialog.getByRole('button', { name: 'Add staff' }) };
}

/** What "Copy the steps" copies. Tests that run at the same time share the clipboard. */
async function copySteps(page: Page): Promise<string> {
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      document.documentElement.dataset.copied = text;
    };
  });
  await page.getByRole('button', { name: 'Copy the steps' }).click();
  await expect(page.getByRole('dialog').getByText(/^Copied\./)).toBeVisible();
  return page.evaluate(() => document.documentElement.dataset.copied!);
}

/** Knows nothing but the steps, not even where the app is. */
async function followSteps(page: Page, steps: string, ownPassword: string) {
  // Each step ends with what to open or type.
  const after = (words: string) => steps.split(words)[1]!.split('\n')[0]!;
  const password = after('Temporary password: ');
  await page.goto(after('Open '));
  const signIn = async (typed: string) => {
    await page.getByLabel('Username').fill(after('Username: '));
    await page.getByLabel('Password', { exact: true }).fill(typed);
    await page.getByRole('button', { name: 'Sign in' }).click();
  };
  await signIn(`${password.slice(0, -1)}0`);
  await expect(page.getByText('Wrong username or password.')).toBeVisible();
  await signIn(password);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Choose a new password'
  );
  await page.getByLabel('Current password', { exact: true }).fill(password);
  await page.getByLabel('New password', { exact: true }).fill(ownPassword);
  await page.getByLabel('New password again', { exact: true }).fill(ownPassword);
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(homeTitle(page)).toBeVisible();
}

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
  await addDoctor(page, unique('Dr Fee'));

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

// The three heads that every clinic starts with belong to `payout.spec.ts`.
test('the owner adds a payout head, changes it, removes it and puts it back', async ({
  page,
  unique,
}) => {
  const head = unique('Implant');
  const renamed = unique('Implant set');
  await page.goto('/settings/payout-heads');
  const add = page.getByRole('button', { name: 'Add', exact: true });
  const name = page.getByLabel('Name');
  const tick = page.getByRole('checkbox', {
    name: 'Pick a doctor from the doctors list',
  });
  await add.click();
  await expect(name).toHaveAccessibleDescription('Enter the name.');
  await name.fill(head);
  await tick.check();
  await name.press('Enter');
  await expect(page.getByText(`Added ${head}.`)).toBeVisible();
  await expect(rowOf(page, head)).toContainText('Picks a doctor');
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('');
  await expect(tick).not.toBeChecked();

  await name.fill(head.toUpperCase());
  await add.click();
  await expect(name).toHaveAccessibleDescription('This is already on the list.');

  await page.getByRole('button', { name: `Change ${head}` }).click();
  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Go back' });
  await expect(row.getByLabel('Name')).toBeFocused();
  await expect(row.getByLabel('Name')).toHaveValue(head);
  await expectAccessible(page);
  await expectOnScale(page);
  await expectNoSidewaysScroll(page);
  await row.getByLabel('Name').fill(renamed);
  await row.getByRole('checkbox').uncheck();
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(rowOf(page, renamed)).toBeVisible();
  await expect(rowOf(page, renamed)).not.toContainText('Picks a doctor');

  await page.getByRole('button', { name: `Change ${renamed}` }).click();
  await row.getByRole('button', { name: 'Remove' }).click();
  const putBack = rowOf(page, renamed).getByRole('button', { name: 'Put back' });
  await expect(putBack).toBeVisible();
  await expectNoSidewaysScroll(page);
  await name.fill(renamed);
  await add.click();
  await expect(name).toHaveAccessibleDescription(
    'This was removed. Put it back instead.'
  );

  await putBack.click();
  await expect(page.getByRole('button', { name: `Change ${renamed}` })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: `Change ${renamed}` })).toBeVisible();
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
  const password = await temporaryPassword(dialog);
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
  await dialog.getByRole('button', { name: 'Save role' }).click();
  await expect(dialog).toBeHidden();
  await staff.goto('/');
  await expect(staff.getByRole('link', { name: /New sale/ })).toBeVisible();

  await page.getByRole('button', { name: fullName }).click();
  await dialog.getByRole('button', { name: 'Make a new password' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'New password is ready' })
  ).toBeVisible();
  const second = await temporaryPassword(dialog);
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

test('someone who gets only the copied steps signs in with them', async ({
  page,
  openAs,
  unique,
}) => {
  test.slow();
  const fullName = unique('Tara');
  const { dialog, add } = await startLogin(page, fullName, 't');
  await add.click();
  await expect(dialog.getByText(`Send this to ${fullName}:`)).toBeVisible();
  await expectAccessible(page);
  await expectOnScale(page);
  await expectNoSidewaysScroll(page);

  const steps = await copySteps(page);
  expect(steps).toMatch(/^Example Clinic: your login\n1\. Open http/);
  const link = dialog.getByRole('link', { name: 'Send on WhatsApp' });
  const whatsApp = new URL((await link.getAttribute('href'))!);
  expect(whatsApp.origin + whatsApp.pathname).toBe('https://wa.me/');
  expect(whatsApp.searchParams.get('text')).toBe(steps);
  // Whoever reads them out has the same steps in front of them.
  const copied = steps.split('\n').slice(1);
  expect(copied).toHaveLength(4);
  for (const [i, line] of copied.entries()) {
    const step = dialog.getByRole('listitem').nth(i);
    await expect(step).toContainText(line.slice(`${i + 1}. `.length));
  }

  await followSteps(await openAs(null), steps, 'my own secret 1');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, fullName)).toBeVisible();
  await expect(rowOf(page, fullName)).not.toContainText(/Temporary password|Never/);

  await page.getByRole('button', { name: fullName }).click();
  await dialog.getByRole('button', { name: 'Make a new password' }).click();
  await expect(dialog.getByText(`Send this to ${fullName}:`)).toBeVisible();
  await followSteps(await openAs(null), await copySteps(page), 'my own secret 2');
});

test('a password is shown also when the app was updated in the meantime', async ({
  page,
  unique,
}) => {
  const fullName = unique('Nisha');
  const { dialog, add } = await startLogin(page, fullName, 'n');
  await updateApp(page);
  await add.click();
  await expect(rowOf(page, fullName).or(dialog.getByRole('listitem'))).not.toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(await temporaryPassword(dialog)).toMatch(/^\w{4}-\w{4}-\w{4}$/);
  // Now the page may load again, and has the new login.
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, fullName)).toContainText('Never');

  await page.getByRole('button', { name: fullName }).click();
  await dialog.getByRole('button', { name: 'Make a new password' }).click();
  await expect(
    dialog.getByRole('heading', { name: 'New password is ready' })
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await temporaryPassword(dialog)).toMatch(/^\w{4}-\w{4}-\w{4}$/);
});

test('where the browser does not copy, the steps are selected to copy by hand', async ({
  page,
  unique,
}) => {
  const { dialog, add } = await startLogin(page, unique('Uma'), 'm');
  await add.click();
  await expect(dialog.getByRole('heading', { name: 'Login is ready' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copy the steps' })).toBeFocused();
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('Not allowed'));
  });
  await page.keyboard.press('Enter');
  const box = dialog.getByRole('textbox', { name: 'Copy this text' });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(/^Example Clinic: your login\n1\. Open http/);
  const selected = await box.evaluate((area: HTMLTextAreaElement) =>
    area.value.slice(area.selectionStart, area.selectionEnd)
  );
  expect(selected).toBe(await box.inputValue());
  await expectAccessible(page);
  await expectOnScale(page);
  await expectNoSidewaysScroll(page);
});

test('a login for a doctor needs the doctor, who can have only one', async ({
  page,
  openAs,
  unique,
}) => {
  test.slow();
  const doctor = unique('Dr Login');
  await addDoctor(page, doctor);
  const { dialog, add } = await startLogin(page, doctor, 'd');
  const which = dialog.getByLabel('Which doctor');
  await expect(which).toBeHidden();
  await dialog.getByRole('radio', { name: /^Doctor/ }).check();
  await add.click();
  await expect(which).toHaveAccessibleDescription(
    'Choose which doctor this login is for.'
  );
  await expect(which).toBeFocused();
  // An owner may well sign for nobody.
  await dialog.getByRole('radio', { name: /^Owner/ }).check();
  await expect(dialog.getByText('Choose which doctor')).toBeHidden();
  await dialog.getByRole('radio', { name: /^Doctor/ }).check();
  await expectAccessible(page);
  await expectOnScale(page);
  await expectNoSidewaysScroll(page);
  await which.selectOption(doctor);
  await add.click();
  await expect(dialog.getByRole('heading', { name: 'Login is ready' })).toBeVisible();
  const steps = await copySteps(page);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, doctor)).toContainText(`Doctor: ${doctor}`);

  const staff = await openAs(null);
  await followSteps(staff, steps, 'my own secret 1');
  await expect(staff.getByText('No patients admitted under you')).toBeVisible();

  await page.getByRole('button', { name: 'Add staff' }).click();
  await dialog.getByRole('radio', { name: /^Doctor/ }).check();
  await expect(dialog).not.toContainText(doctor);
});

test('a login gets another name, a doctor to sign as, and another role', async ({
  page,
  unique,
}) => {
  test.slow();
  const doctor = unique('Dr Owner');
  await addDoctor(page, doctor);
  const [fullName, corrected] = [unique('Farida'), unique('Dr Farida')];
  const { dialog, add } = await startLogin(page, fullName, 'f');
  const signsAs = dialog.getByLabel('Signs discharge summaries as');
  await dialog.getByRole('radio', { name: /^Owner/ }).check();
  await expect(signsAs.locator('option:checked')).toHaveText('Nobody');
  await add.click();
  await dialog.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: fullName }).click();
  const name = dialog.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill(' ');
  await dialog.getByRole('button', { name: 'Save name' }).click();
  await expect(name).toHaveAccessibleDescription('Enter the full name.');
  await name.fill(corrected);
  await name.press('Enter');
  await expect(dialog).toBeHidden();
  const row = rowOf(page, corrected);
  await expect(row).not.toContainText('Doctor:');

  const open = () => page.getByRole('button', { name: corrected }).click();
  const saveDoctor = dialog.getByRole('button', { name: 'Save doctor' });
  const saveRole = dialog.getByRole('button', { name: 'Save role' });
  await open();
  await signsAs.selectOption(doctor);
  await saveDoctor.click();
  await expect(row).toContainText(`Doctor: ${doctor}`);
  await open();
  await expect(signsAs.locator('option:checked')).toHaveText(doctor);
  await signsAs.selectOption('Nobody');
  await saveDoctor.click();
  await expect(row).not.toContainText('Doctor:');

  await open();
  await dialog.getByRole('radio', { name: /^Doctor/ }).check();
  await expect(saveDoctor).toHaveCount(0);
  await saveRole.click();
  const which = dialog.getByLabel('Which doctor');
  await expect(which).toHaveAccessibleDescription(
    'Choose which doctor this login is for.'
  );
  await which.selectOption(doctor);
  await saveRole.click();
  await expect(row).toContainText(`Doctor: ${doctor}`);

  // Out again without a change, by a button that can be seen, and back where one was.
  await page.getByRole('button', { name: corrected }).press('Enter');
  await name.fill('Not saved');
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: corrected })).toBeFocused();
  await open();
  await expect(name).toHaveValue(corrected);
});

test('owners can correct their own name, but not take their own role away', async ({
  page,
}) => {
  await page.goto('/settings/staff');
  await page.getByRole('button', { name: 'Omkar Example (you)' }).click();
  const dialog = page.getByRole('dialog', { name: 'Omkar Example' });
  const name = dialog.getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).toHaveValue('Omkar Example');
  await expect(dialog.getByLabel('Signs discharge summaries as')).toBeVisible();
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Remove access' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await expect(dialog).toBeHidden();
});

// What the answer "yes" does is in `setup.spec.ts`: here it would stop the other desks.
test('a slip on the keyboard does not stop the staff from making bills', async ({
  page,
}) => {
  await page.goto('/settings/staff');
  const box = page.getByRole('checkbox', { name: /^Only the owner makes bills/ });
  await expect(box).toBeEnabled();
  await box.press('Space');
  const question = page.getByRole('dialog', { name: 'Stop staff from making bills?' });
  await expect(question).toBeVisible();
  await expectAccessible(page);
  await expectOnScale(page);
  await expectNoSidewaysScroll(page);
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(box).toBeFocused();
  await expect(box).not.toBeChecked();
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
    ['Payout heads', 'Payout heads'],
    ['Staff', 'Staff logins'],
    ['Assistants', 'Assistants'],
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
    await page.goto('/settings/payout-heads');
    await expect(page.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
  }
});
