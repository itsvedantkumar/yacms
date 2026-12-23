import type { Locator, Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import { expect, expectNoSidewaysScroll, test } from './fixtures';

test.use({ role: 'front_desk' });

const inDays = (days: number) => istDate(new Date(Date.now() + days * 86_400_000));

/** From the form itself: the patient ends up chosen in it. */
async function registerPatient(page: Page, name: string, phone?: string) {
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByText('Female', { exact: true }).click();
  await dialog.getByLabel('Age in years').fill('34');
  if (phone) await dialog.getByLabel('Phone number').fill(phone);
  await dialog.getByRole('button', { name: 'Register patient' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText(name);
}

/** Cards on a computer, a dropdown on a phone. */
async function chooseDoctor(page: Page, name: string) {
  const dropdown = page.getByRole('combobox', { name: 'Doctor' });
  if (await dropdown.isVisible()) {
    const option = dropdown.locator('option', { hasText: name });
    await dropdown.selectOption(await option.getAttribute('value'));
  } else {
    await page.getByRole('radio', { name }).check();
  }
}

const sitting = (page: Page) => page.getByRole('radio', { name: /^10:00 am to 1:00 pm/ });
const booked = (page: Page) => page.getByRole('heading', { name: 'Visit booked' });
const rowOf = (page: Page, name: string) =>
  page.getByRole('row').filter({ hasText: name });

test('a visit is booked, paid and printed, and the next one is a follow-up', async ({
  page,
  unique,
}) => {
  const name = unique('Asha');
  await page.goto('/opd/new');
  await expect(page.getByRole('combobox', { name: 'Patient' })).toBeFocused();
  await registerPatient(page, name);
  await chooseDoctor(page, 'Dr Test Two');
  await expect(sitting(page)).toBeChecked();
  await expect(page.getByRole('radio', { name: 'New visit ₹500' })).toBeChecked();

  await page.getByRole('button', { name: 'Add item or discount' }).click();
  const extras = page.getByRole('dialog', { name: 'Add item or discount' });
  await extras.getByRole('checkbox', { name: 'Injection' }).check();
  await extras.getByLabel('Quantity of Injection').fill('2');
  await extras.getByRole('button', { name: 'Add other item' }).click();
  await extras.getByRole('textbox', { name: 'Other item' }).fill('Bandage');
  await extras.getByLabel('Amount').fill('50');
  await extras.getByRole('button', { name: 'Add discount' }).click();
  await extras.getByLabel('Discount (₹)').fill('100');
  await extras.getByRole('button', { name: 'Done' }).click();
  await expect(extras.getByLabel('Reason for discount')).toHaveAccessibleDescription(
    'Write the reason for the discount.'
  );
  await extras.getByLabel('Reason for discount').fill('Staff family');
  await extras.getByRole('button', { name: 'Done' }).click();
  await expect(extras).toBeHidden();

  const amount = page.getByLabel('Amount received');
  await expect(amount).toHaveValue('650');
  await expectNoSidewaysScroll(page);
  // Enter does what the main button does.
  await amount.press('Enter');
  await expect(booked(page)).toBeVisible();
  const token = await page.getByText(/^Token \d+$/).innerText();
  await expect(page.getByText('Paid', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New visit' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name: 'Print' }).click();
  const paper = page.getByRole('article');
  await expect(paper).toContainText('Bill cum Receipt');
  await expect(paper).toContainText(token.replace('Token ', ''));
  await expect(paper).toContainText('Consultation, Dr Test Two');
  await expect(paper).toContainText('Six Hundred Fifty Rupees Only');

  await page.goto('/opd/new');
  await page.getByRole('combobox', { name: 'Patient' }).fill(name);
  await page.getByRole('option', { name }).click();
  await chooseDoctor(page, 'Dr Test Two');
  await expect(page.getByRole('radio', { name: 'Follow-up ₹0' })).toBeChecked();
  await page.getByRole('button', { name: 'Book visit' }).click();
  await expect(
    page.getByText(`${name} is already booked in this sitting, token`)
  ).toBeVisible();
  await page.getByLabel('Date').selectOption(inDays(1));
  await expect(page.getByRole('radio', { name: 'Follow-up ₹0' })).toBeChecked();
  await page.getByRole('button', { name: 'Book visit' }).click();
  await expect(booked(page)).toBeVisible();
  await expect(page.getByText('₹0', { exact: true })).toBeVisible();
});

test('a known patient is booked and pays without the mouse', async ({ page, unique }) => {
  // The laptop at the desk, whatever the project's own screen is.
  await page.setViewportSize({ width: 1280, height: 800 });
  const name = unique('Keys');
  await page.goto('/opd/new');
  await registerPatient(page, name);

  await page.goto('/opd/new');
  await expect(page.getByRole('combobox', { name: 'Patient' })).toBeFocused();
  await page.keyboard.type(name);
  await expect(page.getByRole('option', { name })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText(name);

  const tabTo = async (target: Locator) => {
    const isFocused = () => target.evaluate((node) => node === document.activeElement);
    for (let i = 0; i < 12 && !(await isFocused()); i++) await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
  };
  const doctors = page.getByRole('radio', { name: /^Dr / });
  await tabTo(doctors.first());
  await page.keyboard.press('Space');
  const doctor = page.getByRole('radio', { name: /^Dr Test Two/ });
  for (let i = await doctors.count(); i > 0 && !(await doctor.isChecked()); i--) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(doctor).toBeChecked();
  await expect(sitting(page)).toBeChecked();

  const amount = page.getByLabel('Amount received');
  await expect(amount).toHaveValue('500');
  await tabTo(amount);
  await page.keyboard.press('Enter');
  await expect(booked(page)).toBeVisible();
  await expect(page.getByText('Paid', { exact: true })).toBeVisible();
});

test('a visit booked without its fee waits for it in the list', async ({
  page,
  unique,
}) => {
  const name = unique('Later');
  await page.goto('/opd/new');
  const phone = `98${String(Math.random()).slice(2, 10).padEnd(8, '0')}`;
  await registerPatient(page, name, phone);
  await chooseDoctor(page, 'Dr Test Two');
  await page.getByRole('button', { name: 'Book only' }).click();
  await expect(booked(page)).toBeVisible();
  await expect(page.getByText('Fee not collected')).toBeVisible();

  await page.getByRole('link', { name: 'See the OPD list' }).click();
  const row = rowOf(page, name);
  await expect(row).toContainText('Fee not collected');
  await expectNoSidewaysScroll(page);
  await row.getByRole('button', { name: 'Collect fee' }).click();
  const dialog = page.getByRole('dialog', { name: 'Collect fee' });
  await dialog.getByLabel('Amount received').fill('200');
  await dialog.getByRole('button', { name: 'Collect fee' }).click();
  await expect(booked(page)).toBeVisible();
  await expect(page.getByText('Part paid')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send on WhatsApp' })).toBeVisible();

  await page.getByRole('link', { name: 'See the OPD list' }).click();
  await expect(row).toContainText('Part paid');
  await row.getByRole('button', { name: 'Cancel visit' }).click();
  await expect(
    page.getByText('This visit has a bill. Ask the owner to cancel the bill first.')
  ).toBeVisible();
});

test('a sitting that fills up meanwhile is refused, until a visit is cancelled', async ({
  page,
  openAs,
  unique,
}, { project }) => {
  // A day of its own, because the browsers share the database.
  const day = inDays(project.name === 'webkit' ? 5 : 8);
  const names = [unique('First'), unique('Second'), unique('Third')];
  const start = async (desk: Page, name: string) => {
    await registerPatient(desk, name);
    await chooseDoctor(desk, 'Dr Test One');
    await desk.getByLabel('Date').selectOption(day);
  };
  await page.goto('/opd/new');
  await start(page, unique('Late'));
  const other = await openAs('front_desk');
  await other.goto('/opd/new');
  for (const name of names) {
    await start(other, name);
    // The main button for another day: the fee is collected at the visit.
    await other.getByRole('button', { name: 'Book only' }).click();
    await expect(booked(other)).toBeVisible();
    await other.getByRole('link', { name: 'New visit' }).click();
    await expect(other.getByRole('heading', { name: 'New OPD visit' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Book only' }).click();
  await expect(
    page.getByText('This sitting is full now. Choose another one.')
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: /Full 3\/3/ })).toBeDisabled();
  await page.getByRole('button', { name: /^Next free day/ }).click();
  await expect(sitting(page)).toBeChecked();

  await page.goto(`/opd?date=${day}`);
  await expect(page.getByText('3 of 3 booked')).toBeVisible();
  const row = rowOf(page, names[1]!);
  await row.getByRole('button', { name: 'Cancel visit' }).click();
  const cancel = page.getByRole('dialog');
  await cancel.getByRole('button', { name: 'Cancel this visit' }).click();
  await expect(cancel.getByLabel('Reason')).toHaveAccessibleDescription(
    'Write the reason.'
  );
  await cancel.getByLabel('Reason').fill('Going out of town');
  await cancel.getByRole('button', { name: 'Cancel this visit' }).click();
  await expect(cancel).toBeHidden();
  await expect(row).toContainText('Cancelled');
  await expect(row).toContainText('Going out of town');
  await expect(page.getByText('2 of 3 booked')).toBeVisible();
});

test('a doctor who is away cannot be chosen for that day', async ({ page }, {
  project,
}) => {
  const day = inDays(project.name === 'webkit' ? 6 : 9);
  await page.goto(`/opd?date=${day}`);
  const doctor = page.getByRole('region', { name: 'Dr Test One' });
  await doctor.getByRole('button', { name: 'Mark doctor away' }).click();
  await page.getByRole('button', { name: 'Yes, doctor is away' }).click();
  const undo = doctor.getByRole('button', { name: 'Undo, doctor is here' });
  await expect(undo).toBeVisible();
  await page.goto('/opd/new');
  await chooseDoctor(page, 'Dr Test One');
  const option = page.getByLabel('Date').locator(`option[value="${day}"]`);
  await expect(option).toBeDisabled();
  await expect(option).toContainText('doctor away');

  await page.goto(`/opd?date=${day}`);
  await undo.click();
  await expect(doctor.getByRole('button', { name: 'Mark doctor away' })).toBeVisible();
});

test('when the doctor is away, a booked patient is called and moved', async ({
  page,
  unique,
}, { project }) => {
  // Days of its own, with only this patient.
  const [day, nextDay] = project.name === 'webkit' ? [15, 16] : [18, 19];
  const name = unique('Mover');
  const phone = `97${String(Math.random()).slice(2, 10).padEnd(8, '0')}`;
  await page.goto('/opd/new');
  await registerPatient(page, name, phone);
  await chooseDoctor(page, 'Dr Test One');
  await page.getByLabel('Date').selectOption(inDays(day!));
  await page.getByRole('button', { name: 'Collect the fee now' }).click();
  await page.getByLabel('Amount received').fill('200');
  await page.getByRole('button', { name: 'Book and collect fee' }).click();
  await expect(booked(page)).toBeVisible();
  const billNo = await page.getByRole('link', { name: /^OPD\// }).innerText();

  await page.getByRole('link', { name: 'See the OPD list' }).click();
  const doctor = page.getByRole('region', { name: 'Dr Test One' });
  await doctor.getByRole('button', { name: 'Mark doctor away' }).click();
  await expect(page.getByText('1 patient is already booked.')).toBeVisible();
  await page.getByRole('button', { name: 'Yes, doctor is away' }).click();
  const row = rowOf(page, name);
  await expect(row.getByRole('link', { name: `Call ${phone}` })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await row.getByRole('link', { name: `Move visit of ${name}` }).click();
  await expect(page.getByRole('heading', { name: 'Move visit' })).toBeVisible();
  // The next free day is chosen already.
  await expect(page.getByLabel('Date')).toHaveValue(inDays(nextDay!));
  await expect(sitting(page)).toBeChecked();
  await expect(page.locator(`option[value="${inDays(day!)}"]`)).toBeDisabled();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Move visit' }).click();
  await expect(page.getByRole('heading', { name: 'Visit moved' })).toBeVisible();
  await expect(page.getByText('Token 1', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: billNo })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send on WhatsApp' })).toBeVisible();

  await page.getByRole('link', { name: /^Back to the list of/ }).click();
  await expect(row).toContainText('Moved to');
  await expect(row.getByRole('link', { name: /^Move visit/ })).toBeHidden();

  await page.goto(`/opd?date=${inDays(nextDay!)}`);
  await expect(rowOf(page, name)).toContainText('Part paid');
  await doctor.getByRole('link', { name: 'Print list' }).click();
  const printed = page.getByRole('article').getByRole('row').filter({ hasText: name });
  await expect(printed).toContainText('34 y');
  await expect(printed).toContainText('₹300 to pay');
  await expectNoSidewaysScroll(page);
});

test('picking a patient shows what they still owe, with a way to pay', async ({
  page,
  unique,
}) => {
  const name = unique('Owing');
  await page.goto('/opd/new');
  await registerPatient(page, name);
  await chooseDoctor(page, 'Dr Test Two');
  await page.getByLabel('Amount received').fill('200');
  await page.getByRole('button', { name: 'Book and collect fee' }).click();
  await expect(booked(page)).toBeVisible();
  const billNo = await page.getByRole('link', { name: /^OPD\// }).innerText();

  const pick = async () => {
    await page.goto('/opd/new');
    await page.getByRole('combobox', { name: 'Patient' }).fill(name);
    await page.getByRole('option', { name }).click();
    await chooseDoctor(page, 'Dr Test Two');
    await expect(page.getByRole('radio', { name: 'Follow-up ₹0' })).toBeChecked();
  };
  await pick();
  await expect(page.getByText('Old balance: ₹300')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: `Take ₹300 for ${billNo}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Take payment' });
  await expect(dialog.getByLabel('Amount received')).toHaveValue('300');
  await dialog.getByRole('button', { name: 'Save payment' }).click();
  await expect(dialog).toBeHidden();
  // Leaving while the updated bill still loads is reported as an error by WebKit.
  await expect(page.getByRole('button', { name: 'Take payment' })).toBeHidden();
  await pick();
  await expect(page.getByText('Old balance')).toBeHidden();
});

test('what is missing is said next to it', async ({ page }) => {
  await page.goto('/opd/new');
  await page.getByRole('button', { name: 'Book and collect fee' }).click();
  await expect(
    page.getByRole('combobox', { name: 'Patient' })
  ).toHaveAccessibleDescription('Choose the patient.');
  await expect(page.getByText('Choose the doctor.')).toBeVisible();
  await page.goto('/opd/bill/new');
  await page.getByRole('button', { name: 'Make bill' }).click();
  await expect(page.getByText('Choose the patient.')).toBeVisible();
  await expect(page.getByText('Tick a service, or add another item.')).toBeVisible();
});

test('services are billed without a visit', async ({ page, unique }) => {
  await page.goto('/opd');
  await page.getByRole('link', { name: 'Bill without a visit' }).click();
  await registerPatient(page, unique('Dressing'));
  await page.getByRole('checkbox', { name: 'Dressing' }).check();
  await page.getByRole('checkbox', { name: 'ECG' }).check();
  await expect(page.getByLabel('Amount received')).toHaveValue('800');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Make bill' }).click();
  await expect(page.getByRole('heading', { name: /^Bill OPD\// })).toBeVisible();
  await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
});
