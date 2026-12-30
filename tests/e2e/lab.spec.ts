import type { Page } from '@playwright/test';
import {
  expect,
  expectNoSidewaysScroll,
  main,
  startAgain,
  startFor,
  test,
} from './fixtures';

test.use({ role: 'lab' });

/** Opens a new lab bill and registers this patient in it. */
async function startBill(page: Page, name: string) {
  await page.goto('/lab/bill/new');
  await expect(
    page.getByRole('combobox', { name: 'Patient', exact: true })
  ).toBeFocused();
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
  await page.getByRole('button', { name: 'Make bill for ₹850' }).click();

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
  await row.getByRole('link', { name: /^LAB\// }).click();
  await expect(page.getByRole('heading', { name: /^Bill LAB\// })).toBeVisible();
});

test('starting a lab bill again leaves nothing of the patient before', async ({
  page,
  unique,
}) => {
  test.slow();
  const [before, next] = [unique('Before'), unique('Next')];
  const patientBox = page.getByRole('combobox', { name: 'Patient', exact: true });
  const expectEmpty = async () => {
    await expect(patientBox).toBeFocused();
    await expect(patientBox).toHaveValue('');
    await expect(page.getByText(before)).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Chosen tests' })).toHaveCount(0);
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0);
    await expect(page.getByLabel('Amount received')).toHaveCount(0);
  };
  await startBill(page, before);
  // The patient is in the address, and is not in the next one.
  await startFor(page, before, 'New lab bill');
  await page.getByRole('checkbox', { name: 'Thyroid profile' }).check();
  await page.getByLabel('Amount received').fill('111');
  await startAgain(page);
  await expectEmpty();

  // The patient was found by hand, so the address says nothing.
  await patientBox.fill(before);
  await page.getByRole('option', { name: before }).click();
  await page.getByRole('checkbox', { name: 'Thyroid profile' }).check();
  await startAgain(page);
  await expectEmpty();

  await startBill(page, next);
  await page.getByRole('checkbox', { name: 'Urine routine' }).check();
  await page.getByRole('button', { name: 'Make bill for ₹120' }).click();
  await expect(page.getByRole('heading', { name: /^Bill LAB\// })).toBeVisible();
  await expect(main(page).getByRole('link', { name: next })).toBeVisible();
  await expect(main(page)).not.toContainText(before);
});

test('the lab moves between its two lists', async ({ page, openAs }) => {
  await page.goto('/lab');
  const tabs = main(page).getByRole('navigation', { name: 'Lab' });
  await tabs.getByRole('link', { name: 'Lab bills' }).click();
  await expect(page.getByRole('heading', { name: 'Lab bills', level: 1 })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Lab bills' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expect(page.getByRole('link', { name: 'New lab bill' })).toHaveCount(1);
  const owner = await openAs('owner');
  await owner.goto('/lab/bills');
  await main(owner).getByRole('link', { name: 'New lab bill' }).click();
  await expect(owner.getByRole('heading', { name: 'New lab bill' })).toBeVisible();
  await main(owner).getByRole('link', { name: 'Back to Lab' }).click();
  await expect(owner.getByRole('heading', { name: 'Lab', level: 1 })).toBeVisible();

  // The front desk may only read the bills.
  const desk = await openAs('front_desk');
  await desk.goto('/lab/bills');
  await expect(desk.getByRole('heading', { name: 'Lab bills', level: 1 })).toBeVisible();
  await expect(desk.getByRole('navigation', { name: 'Lab', exact: true })).toHaveCount(0);
  await expect(desk.getByRole('link', { name: 'New lab bill' })).toHaveCount(0);
});

test('what the last click did stays in view at the top', async ({ page }) => {
  await page.goto('/lab');
  // Low enough that the list is longer than the screen, however few bills it has.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 200 });
  const line = page.getByText('The oldest is first.');
  await expect(line).toBeVisible();
  // What stays there: the search on a laptop, the bar with the menu on a phone.
  const isPhone = page.viewportSize()!.width < 1024;
  const bar = page.locator(`[data-shell="${isPhone ? 'menu-button' : 'header'}"]`);
  const { height } = (await bar.boundingBox())!;
  const { y: before } = (await line.boundingBox())!;
  // A little further than to where it stops.
  await page.evaluate((top) => window.scrollTo(0, top), before - height + 30);
  await expect(line).toBeInViewport({ ratio: 1 });
  expect((await bar.boundingBox())!.y).toBe(0);
  expect(Math.round((await line.boundingBox())!.y)).toBe(Math.round(height));
});

test('nothing is saved without a patient and a test', async ({ page }) => {
  await page.goto('/lab/bill/new');
  await page.getByRole('button', { name: 'Make bill' }).click();
  const patient = page.getByRole('combobox', { name: 'Patient', exact: true });
  await expect(patient).toHaveAccessibleDescription('Choose the patient.');
  await expect(patient).toBeFocused();
  await expect(page.getByLabel('Tests', { exact: true })).toHaveAccessibleDescription(
    'Choose at least one test.'
  );
});

test('more than the bill cannot be paid', async ({ page, unique }) => {
  const name = unique('Mira');
  await startBill(page, name);
  await page.getByRole('checkbox', { name: 'Urine routine' }).check();
  const amount = page.getByLabel('Amount received');
  await amount.fill('121');
  await page.getByRole('button', { name: 'Make bill' }).click();
  await expect(amount).toHaveAccessibleDescription(
    'Amount is more than the balance due (₹120).'
  );
  await amount.fill('20');
  await page.getByRole('button', { name: 'Make bill' }).click();
  await expect(page.getByText('Part paid', { exact: true })).toBeVisible();

  // The same words in the worklist, whose whole row opens the bill.
  const address = page.url();
  await page.goto('/lab');
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('Part paid');
  await expect(row).toContainText('₹100 to pay');
  await row.getByRole('link', { name }).click();
  await expect(page).toHaveURL(address);
});

test('tests of an admitted patient go on the IPD account', async ({ page }, {
  project,
}) => {
  const inPatient = `Ward Sample ${project.name}`;
  const { promise: mayAnswer, resolve: letAnswer } = Promise.withResolvers<void>();
  await page.route('**/lab/bill/new', async (route) => {
    if (route.request().method() === 'POST') await mayAnswer;
    await route.continue();
  });
  await page.goto('/lab/bill/new');
  await page.getByRole('combobox', { name: 'Patient', exact: true }).fill(inPatient);
  await page.getByRole('option', { name: inPatient }).click();
  await page.getByRole('checkbox', { name: 'Blood sugar, fasting' }).check();
  // Nobody can take the money before it is known where the bill goes.
  await expect(page.getByRole('button', { name: 'One moment…' })).toBeDisabled();
  await expect(page.getByLabel('Amount received')).toBeHidden();
  letAnswer();
  await expect(page.getByText(/^This patient is admitted/)).toBeVisible();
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
  await page.getByRole('button', { name: 'Make bill' }).click();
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
