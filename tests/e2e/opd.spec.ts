import type { Locator, Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import {
  expect,
  expectNoSidewaysScroll,
  main,
  patientIsChecked,
  startAgain,
  startFor,
  test,
} from './fixtures';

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
const paneOf = (page: Page, name: string) =>
  page.getByRole('region', { name: `Visit of ${name}` });
const listOf = (page: Page, doctor: string) => page.getByRole('region', { name: doctor });
const said = (page: Page) => page.locator('[data-toast]');
const isWhite = ['background-color', 'rgb(255, 255, 255)'] as const;

/** In the window that a "Collect" button opened: all of it, or only this part. */
async function collect(page: Page, name: string, rupees: number, isPart = false) {
  const dialog = page.getByRole('dialog', { name: `Collect from ${name}` });
  if (isPart) {
    await dialog.getByRole('button', { name: /part payment/i }).click();
    await dialog.getByLabel('Amount received').fill(String(rupees));
    await expectNoSidewaysScroll(page);
  }
  await dialog.getByRole('button', { name: `Collect ₹${rupees}`, exact: true }).click();
  await expect(said(page)).toContainText(`₹${rupees} collected from ${name}, Cash.`);
  await expect(dialog).toBeHidden();
}

/** Not today, whose places the tests of all files share. */
const QUIET_DAY = inDays(3);

/** Books without the fee; ends on "Visit booked". Returns the id of the visit. */
async function bookOnly(page: Page, name: string, day = QUIET_DAY): Promise<string> {
  await page.goto('/opd/new');
  await registerPatient(page, name);
  await chooseDoctor(page, 'Dr Test Two');
  await page.getByLabel('Date').selectOption(day);
  await page.getByRole('button', { name: 'Book only' }).click();
  await expect(booked(page)).toBeVisible();
  await expect(main(page)).toBeFocused();
  return new URL(page.url()).searchParams.get('booked')!;
}

/** One of the doctors of the day: a link on a computer, a line of a dropdown on a phone. */
const inStrip = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Doctors' })
    .getByRole('link', { name })
    .or(
      page
        .getByRole('combobox', { name: 'Doctors' })
        .locator('option')
        .filter({ hasText: name })
    );

/** The list of one doctor on the day on screen. */
async function showDoctor(page: Page, name: string) {
  const dropdown = page.getByRole('combobox', { name: 'Doctors' });
  if (await dropdown.isVisible()) {
    const address = await inStrip(page, name).getAttribute('value');
    await dropdown.selectOption(address);
  } else await inStrip(page, name).click();
  await expect(listOf(page, name)).toBeVisible();
}

async function openVisit(page: Page, name: string): Promise<Locator> {
  await rowOf(page, name).getByRole('link', { name }).click();
  await expect(paneOf(page, name)).toBeVisible();
  return paneOf(page, name);
}

/** On a small screen the open visit stands in place of the list. */
async function backToList(page: Page) {
  const back = page.getByRole('link', { name: 'Back to the list' });
  if (await back.isVisible()) await back.click();
}

test('a visit is booked, paid and printed, and the next one is a follow-up', async ({
  page,
  unique,
}) => {
  const name = unique('Asha');
  await page.goto('/opd/new');
  await expect(
    page.getByRole('combobox', { name: 'Patient', exact: true })
  ).toBeFocused();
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
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name: 'Print' }).click();
  const paper = page.getByRole('article');
  await expect(paper).toContainText('Bill cum Receipt');
  await expect(paper).toContainText(token.replace('Token ', ''));
  await expect(paper).toContainText('Consultation, Dr Test Two');
  await expect(paper).toContainText('Six Hundred Fifty Rupees Only');

  await page.goto('/opd/new');
  await page.getByRole('combobox', { name: 'Patient', exact: true }).fill(name);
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

test('a visit type chosen before the earlier visits are known stays chosen', async ({
  page,
  unique,
}) => {
  const name = unique('Seen');
  await bookOnly(page, name);
  const { promise: mayAnswer, resolve: letAnswer } = Promise.withResolvers<void>();
  await page.route('**/opd/new', async (route) => {
    if (route.request().method() === 'POST') await mayAnswer;
    await route.continue();
  });
  const newVisit = page.getByRole('radio', { name: 'New visit ₹500' });
  const followUp = page.getByRole('radio', { name: 'Follow-up ₹0' });
  const fee = main(page).getByText('Fee', { exact: true });

  await page.goto('/opd/new');
  await page.getByRole('combobox', { name: 'Patient', exact: true }).fill(name);
  await page.getByRole('option', { name }).click();
  await chooseDoctor(page, 'Dr Test Two');
  await page.getByLabel('Date').selectOption(inDays(4));
  // The answer decides on the price, so there is none yet.
  await expect(page.getByText('Looking up earlier visits…')).toBeVisible();
  await expect(page.getByRole('button', { name: 'One moment…' })).toBeDisabled();
  await expect(newVisit).not.toBeChecked();
  await expect(followUp).not.toBeChecked();
  await expect(fee).toBeHidden();

  await newVisit.click();
  await expect(newVisit).toBeChecked();
  await expect(fee).toBeVisible();
  await expect(page.getByRole('button', { name: 'Book only' })).toBeEnabled();
  letAnswer();
  await expect(page.getByText(/^Seen on/)).toBeVisible();
  await expect(newVisit).toBeChecked();

  // It was meant for this doctor and this patient only.
  await chooseDoctor(page, 'Dr Test One');
  await chooseDoctor(page, 'Dr Test Two');
  await expect(followUp).toBeChecked();
  await newVisit.click();
  await followUp.click();
  await page.getByRole('button', { name: 'Change' }).click();
  await registerPatient(page, unique('Unseen'));
  await expect(newVisit).toBeChecked();
  await expect(page.getByText(/^Seen on/)).toBeHidden();
});

test('starting again with the keyboard leaves nothing of the patient before', async ({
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
    await expect(page.getByRole('radio', { name: /^Dr /, checked: true })).toHaveCount(0);
    await expect(page.getByLabel('Amount received')).toHaveCount(0);
  };
  const fillIn = async () => {
    await chooseDoctor(page, 'Dr Test Two');
    await page.getByRole('button', { name: 'Add item or discount' }).click();
    const extras = page.getByRole('dialog', { name: 'Add item or discount' });
    await extras.getByRole('checkbox', { name: 'ECG' }).check();
    await extras.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByLabel('Amount received')).toHaveValue('800');
  };
  await page.goto('/opd/new');
  await registerPatient(page, before);
  // The patient is in the address, and is not in the next one.
  await startFor(page, before, 'New visit');
  await fillIn();
  await startAgain(page);
  await expectEmpty();

  // The patient was found by hand, so the address says nothing.
  await patientBox.fill(before);
  await page.getByRole('option', { name: before }).click();
  await fillIn();
  await startAgain(page);
  await expectEmpty();

  await registerPatient(page, next);
  await chooseDoctor(page, 'Dr Test Two');
  await expect(page.getByLabel('Amount received')).toHaveValue('500');
  await page.getByRole('button', { name: 'Book and collect fee' }).click();
  await expect(booked(page)).toBeVisible();
  await expect(main(page)).toContainText(next);
  await expect(main(page)).not.toContainText(before);
});

test('a known patient is booked and pays without the mouse', async ({
  page,
  unique,
  browserName,
}) => {
  // The laptop at the desk, whatever the project's own screen is.
  await page.setViewportSize({ width: 1280, height: 800 });
  const name = unique('Keys');
  await page.goto('/opd/new');
  await registerPatient(page, name);

  await patientIsChecked(page);
  await page.goto('/opd/new');
  await expect(
    page.getByRole('combobox', { name: 'Patient', exact: true })
  ).toBeFocused();
  await page.keyboard.type(name);
  await expect(page.getByRole('option', { name })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText(name);

  // On a Mac, Safari passes over buttons and choices unless Option is held as well.
  const isMacSafari = browserName === 'webkit' && process.platform === 'darwin';
  const next = isMacSafari ? 'Alt+Tab' : 'Tab';
  const tabTo = async (target: Locator) => {
    const isFocused = () => target.evaluate((node) => node === document.activeElement);
    for (let i = 0; i < 12 && !(await isFocused()); i++) await page.keyboard.press(next);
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
  // The next step is blue, and the button beside the title white.
  const newVisit = main(page).getByRole('link', { name: 'New visit' });
  await expect(newVisit).toHaveCSS(...isWhite);
  const next = main(page).getByRole('link', { name: 'Collect ₹500' });
  await expect(next).not.toHaveCSS(...isWhite);

  await page.getByRole('link', { name: 'See the OPD list' }).click();
  const row = rowOf(page, name);
  const inRow = row.getByRole('button', { name: `Collect ₹500 from ${name}` });
  await expect(inRow).toBeVisible();
  await expect(row).toContainText(phone);
  await expectNoSidewaysScroll(page);
  const pane = await openVisit(page, name);
  await expect(pane.getByText('Fee not collected')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await pane.getByRole('button', { name: 'Collect ₹500' }).click();
  await collect(page, name, 200, true);
  await expect(pane.getByText('Part paid')).toBeVisible();
  await expect(pane.getByRole('link', { name: /^OPD\// })).toBeVisible();
  await expect(pane.getByRole('link', { name: 'Print' })).toBeVisible();
  await expect(pane.getByRole('button', { name: 'Send bill on WhatsApp' })).toBeVisible();

  await pane.getByRole('button', { name: 'Collect ₹300' }).click();
  await collect(page, name, 300);
  // The status, and the line with the amount.
  await expect(pane.getByText('Paid', { exact: true })).toHaveCount(2);

  await pane.getByRole('button', { name: 'Cancel visit' }).click();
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
    await main(other).getByRole('link', { name: 'New visit' }).click();
    await expect(other.getByRole('heading', { name: 'New visit' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Book only' }).click();
  await expect(
    page.getByText('This sitting is full now. Choose another one.')
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: /Full 3\/3/ })).toBeDisabled();
  await page.getByRole('button', { name: /^Next free day/ }).click();
  await expect(sitting(page)).toBeChecked();

  await page.goto(`/opd?date=${day}`);
  await showDoctor(page, 'Dr Test One');
  const list = listOf(page, 'Dr Test One');
  await expect(list.getByText('3 of 3 booked')).toBeVisible();
  await expect(inStrip(page, 'Dr Test One')).toContainText(/full/i);
  const pane = await openVisit(page, names[1]!);
  await pane.getByRole('button', { name: 'Cancel visit' }).click();
  const cancel = page.getByRole('dialog');
  await cancel.getByRole('button', { name: 'Cancel this visit' }).click();
  await expect(cancel.getByLabel('Reason')).toHaveAccessibleDescription(
    'Write the reason.'
  );
  await cancel.getByLabel('Reason').fill('Going out of town');
  await cancel.getByRole('button', { name: 'Cancel this visit' }).click();
  await expect(cancel).toBeHidden();
  await expect(pane.getByText('Going out of town')).toBeVisible();
  await expect(pane.getByRole('button')).toHaveCount(0);
  await backToList(page);
  const row = rowOf(page, names[1]!);
  await expect(row).toContainText('Cancelled');
  await expect(row).toContainText('Going out of town');
  await expect(list.getByText('2 of 3 booked')).toBeVisible();
  await expect(inStrip(page, 'Dr Test One')).toContainText('2 of 3');
});

test('a doctor who is away cannot be chosen for that day', async ({ page }, {
  project,
}) => {
  const day = inDays(project.name === 'webkit' ? 6 : 9);
  await page.goto(`/opd?date=${day}`);
  await showDoctor(page, 'Dr Test One');
  const markAway = page.getByRole('button', { name: 'Mark doctor away' });
  await markAway.click();
  await expect(page.getByRole('dialog', { name: 'Dr Test One is away?' })).toBeVisible();
  await page.getByRole('button', { name: 'Yes, doctor is away' }).click();
  const undo = page.getByRole('button', { name: 'Undo, doctor is here' });
  await expect(undo).toBeVisible();
  await expect(listOf(page, 'Dr Test One').getByText('Doctor away')).toBeVisible();
  await page.goto('/opd/new');
  await chooseDoctor(page, 'Dr Test One');
  const option = page.getByLabel('Date').locator(`option[value="${day}"]`);
  await expect(option).toBeDisabled();
  await expect(option).toContainText('doctor away');

  await page.goto(`/opd?date=${day}`);
  await showDoctor(page, 'Dr Test One');
  await undo.click();
  await expect(markAway).toBeVisible();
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
  await page.getByRole('button', { name: 'Mark doctor away' }).click();
  await expect(page.getByText('1 patient is already booked.')).toBeVisible();
  await page.getByRole('button', { name: 'Yes, doctor is away' }).click();
  const row = rowOf(page, name);
  await expect(row.getByRole('link', { name: `Call ${phone}` })).toBeVisible();
  await expectNoSidewaysScroll(page);

  const pane = await openVisit(page, name);
  await expect(pane.getByText('The doctor is away on this day.')).toBeVisible();
  await expect(pane.getByRole('link', { name: `Call ${phone}` })).toBeVisible();
  await pane.getByRole('link', { name: 'Move visit' }).click();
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
  await expect(page.getByRole('button', { name: 'Send bill on WhatsApp' })).toBeVisible();

  await page.getByRole('link', { name: /^Back to the list of/ }).click();
  await expect(row).toContainText('Moved to');
  await openVisit(page, name);
  await expect(pane.getByRole('link', { name: 'Move visit' })).toBeHidden();

  await page.goto(`/opd?date=${inDays(nextDay!)}`);
  await showDoctor(page, 'Dr Test One');
  await expect(
    rowOf(page, name).getByRole('button', { name: `Collect ₹300 from ${name}` })
  ).toBeVisible();
  await openVisit(page, name);
  await expect(pane.getByText('Part paid')).toBeVisible();
  await backToList(page);
  await page.getByRole('link', { name: 'Print list' }).click();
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
    await page.getByRole('combobox', { name: 'Patient', exact: true }).fill(name);
    await page.getByRole('option', { name }).click();
    await chooseDoctor(page, 'Dr Test Two');
    await expect(page.getByRole('radio', { name: 'Follow-up ₹0' })).toBeChecked();
  };
  await pick();
  await expect(page.getByText('Old balance: ₹300')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: `Collect ₹300 for ${billNo}` }).click();
  await collect(page, name, 300);
  // Leaving while the updated bill still loads is reported as an error by WebKit.
  await expect(main(page).getByRole('button', { name: /^Collect/ })).toHaveCount(0);
  await pick();
  await expect(page.getByText('Old balance')).toBeHidden();
});

test('what is missing is said next to it', async ({ page }) => {
  await page.goto('/opd/new');
  await page.getByRole('button', { name: 'Book and collect fee' }).click();
  await expect(
    page.getByRole('combobox', { name: 'Patient', exact: true })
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

test('the fee is collected from its row, without opening the visit', async ({
  page,
  unique,
}) => {
  const name = unique('Row');
  await bookOnly(page, name);
  await page.getByRole('link', { name: 'See the OPD list' }).click();
  const row = rowOf(page, name);
  const inRow = row.getByRole('button', { name: `Collect ₹500 from ${name}` });
  await expect(inRow).toBeVisible();
  const address = page.url();
  await inRow.click();
  await collect(page, name, 500);
  await expect(row).toContainText('Paid');
  await expect(row.getByRole('button')).toHaveCount(0);
  await expect(row.getByRole('link', { name })).toBeFocused();
  await expect(paneOf(page, name)).toBeHidden();
  expect(page.url()).toBe(address);
});

test('the fee is collected beside the list, which shows it at once', async ({
  page,
  unique,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const name = unique('Beside');
  await bookOnly(page, name);
  await page.getByRole('link', { name: 'See the OPD list' }).click();
  const row = rowOf(page, name);
  await expect(page.getByText('Choose a visit to see its fee here.')).toBeVisible();
  // Lost when the browser loads the page again.
  await page.evaluate(() => document.body.setAttribute('data-same-page', ''));

  const pane = await openVisit(page, name);
  await expect(row).toHaveAttribute('aria-current', 'true');
  const inRow = row.getByRole('button', { name: `Collect ₹500 from ${name}` });
  await expect(inRow).toBeVisible();
  const inPane = pane.getByRole('button', { name: 'Collect ₹500' });
  await expect(inPane).toBeInViewport({ ratio: 1 });
  // The one blue button of the screen.
  await expect(inPane).not.toHaveCSS(...isWhite);
  const newVisit = main(page).getByRole('link', { name: 'New visit' });
  await expect(newVisit).toHaveCSS(...isWhite);
  await inPane.click();
  await collect(page, name, 500);
  await expect(row).toContainText('Paid');
  await expect(inRow).toBeHidden();
  await expect(pane.getByRole('link', { name: /^OPD\// })).toBeVisible();
  await expect(inPane).toBeHidden();
  await expect(page.locator('body[data-same-page]')).toHaveCount(1);

  await page.goBack();
  await expect(pane).toBeHidden();
  await expect(row).toBeVisible();
});

test('an item is added to the bill of a paid visit', async ({ page, unique }) => {
  const name = unique('Dressed');
  // The other tests take all 20 places of the quiet day but two.
  await bookOnly(page, name, inDays(4));
  await page.getByRole('link', { name: 'See the OPD list' }).click();
  const pane = await openVisit(page, name);
  await pane.getByRole('button', { name: 'Collect ₹500' }).click();
  await collect(page, name, 500);
  const link = pane.getByRole('link', { name: /^OPD\// });
  const billNo = await link.innerText();
  const bill = (await link.getAttribute('href'))!;

  await pane.getByRole('button', { name: 'Add item' }).click();
  const dialog = page.getByRole('dialog', { name: `Add item for ${name}` });
  await expect(dialog.getByRole('button', { name: /^(Collect|Save)/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Add other item' }).click();
  const item = dialog.getByRole('group', { name: 'Other item 1' });
  await item.getByLabel('Amount').fill('0');
  await dialog.getByRole('button', { name: 'Save bill, collect nothing' }).click();
  await expect(item.getByText('Write what it is.')).toBeVisible();
  await expect(item.getByText('Enter an amount above zero.')).toBeVisible();
  await expect(pane).toContainText('₹500');

  await item.getByRole('textbox', { name: 'Other item' }).fill('Dressing');
  await item.getByLabel('Amount').fill('250');
  await expectNoSidewaysScroll(page);
  await dialog.getByRole('button', { name: 'Collect ₹250', exact: true }).click();
  await expect(said(page)).toContainText(`₹250 collected from ${name}, Cash.`);
  await expect(dialog).toBeHidden();
  await expect(pane).toContainText('₹750');
  await expect(link).toHaveText(billNo);
  await expect(pane.getByRole('button', { name: /^Collect/ })).toHaveCount(0);

  await page.goto(`${bill}/print`);
  const paper = page.getByRole('article');
  await expect(paper).toContainText(billNo);
  await expect(paper).toContainText('Consultation, Dr Test Two');
  await expect(paper).toContainText('Dressing');
  await expect(paper).toContainText('₹750');
  await expect(paper.getByText(/^Paid by Cash/)).toHaveCount(2);
  await expect(paper).toContainText(/Balance due\s*₹0/);
});

test('the cursor stays in the box that brings the payment back', async ({
  page,
  unique,
}) => {
  const name = unique('Cursor');
  await bookOnly(page, name);
  await page.getByRole('link', { name: 'See the OPD list' }).click();
  await rowOf(page, name).getByRole('button', { name: 'Collect' }).click();
  const dialog = page.getByRole('dialog', { name: `Collect from ${name}` });
  await dialog.getByRole('button', { name: /^Discount, part payment/ }).click();
  const received = dialog.getByLabel('Amount received');
  await expect(received).toBeFocused();
  await dialog.getByRole('button', { name: 'Add discount' }).click();
  const discount = dialog.getByLabel('Discount (₹)');
  await discount.fill('500');
  // Nothing is left to pay.
  await expect(received).toBeHidden();
  await discount.press('Backspace');
  await expect(received).toHaveValue('450');
  await expect(discount).toBeFocused();
  await expect(discount).toHaveValue('50');
});

test('after a lost answer the message names the payment that was saved', async ({
  page,
  unique,
}) => {
  const name = unique('Lost');
  await bookOnly(page, name);
  await page.getByRole('link', { name: 'See the OPD list' }).click();
  await rowOf(page, name).getByRole('button', { name: 'Collect' }).click();
  const dialog = page.getByRole('dialog', { name: `Collect from ${name}` });
  let isLost = false;
  await page.route(/\/opd/, async (route) => {
    if (isLost || route.request().method() !== 'POST') return route.fallback();
    isLost = true;
    // The clinic gets it and answers, but nobody hears that.
    await route.fetch();
    await route.abort();
  });
  const button = dialog.getByRole('button', { name: 'Collect ₹500', exact: true });
  await button.click();
  await expect(dialog.getByText(/^The server did not answer/)).toBeVisible();
  await dialog.getByText('UPI', { exact: true }).click();
  await button.click();
  await expect(said(page)).toContainText(`₹500 collected from ${name}, Cash.`);
});

test('the address alone brings back the day, the doctor and the visit', async ({
  page,
  openAs,
  unique,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const name = unique('Address');
  const visit = await bookOnly(page, name);
  await page.getByRole('link', { name: 'See the OPD list' }).click();
  await openVisit(page, name);
  await expect(page).toHaveURL(
    ({ searchParams }) =>
      searchParams.get('date') === QUIET_DAY &&
      searchParams.has('doctor') &&
      searchParams.get('visit') === visit
  );
  const address = page.url();
  await page.reload();
  await expect(paneOf(page, name)).toBeVisible();

  const other = await openAs('owner');
  await other.setViewportSize({ width: 1280, height: 800 });
  for (const link of [address, `/opd?visit=${visit}`]) {
    await other.goto(link);
    await expect(paneOf(other, name)).toBeVisible();
  }
  const chosen = other.getByRole('navigation', { name: 'Doctors' });
  await expect(chosen.locator('[aria-current=true]')).toContainText('Dr Test Two');
});

test('a visit or doctor that does not fit shows the plain list', async ({
  page,
  unique,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const visit = await bookOnly(page, unique('Foreign'));
  await page.goto(`/opd?date=${QUIET_DAY}`);
  const strip = page.getByRole('navigation', { name: 'Doctors' });
  const one = await strip.getByRole('link', { name: 'Dr Test One' }).getAttribute('href');
  for (const address of [
    '/opd?visit=999999999',
    '/opd?visit=99999999999999999999',
    '/opd?visit=made-up&doctor=made-up&date=2026-02-31',
    '/opd?doctor=999999999',
    `/opd?visit=${visit}&visit=${visit}`,
    // One that exists, with another doctor and on another day.
    `${one}&visit=${visit}`,
    `/opd?date=${inDays(1)}&visit=${visit}`,
  ]) {
    expect((await page.goto(address))!.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'OPD', level: 1 })).toBeVisible();
    await expect(strip.locator('[aria-current=true]')).toHaveCount(1);
    await expect(page.getByText('Choose a visit to see its fee here.')).toBeVisible();
  }
});

test('on a phone the visit takes the place of the list', async ({ page, unique }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const name = unique('Pocket');
  await bookOnly(page, name);
  await page.getByRole('link', { name: 'See the OPD list' }).click();
  await openVisit(page, name);
  await expect(page.getByRole('table')).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Doctors' })).toBeHidden();
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'Back to the list' }).click();
  await expect(rowOf(page, name)).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Doctors' })).toBeVisible();
  await expect(paneOf(page, name)).toBeHidden();
});

test('a pending bill is paid beside the list and leaves it', async ({ page, unique }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const name = unique('Pending');
  await page.goto('/opd/bill/new');
  await registerPatient(page, name);
  await page.getByRole('checkbox', { name: 'ECG' }).check();
  await page.getByLabel('Amount received').fill('100');
  await page.getByRole('button', { name: 'Make bill' }).click();
  await expect(page.getByRole('heading', { name: /^Bill OPD\// })).toBeVisible();

  await page.goto('/dues');
  const row = rowOf(page, name);
  await expect(row).toContainText('₹200');
  await row.getByRole('link', { name }).click();
  const pane = main(page).getByRole('region', { name: /^Bill OPD\// });
  await expect(pane.getByRole('link', { name })).toBeVisible();
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expectNoSidewaysScroll(page);
  await pane.getByRole('button', { name: 'Collect ₹200' }).click();
  await collect(page, name, 200);
  await expect(row).toBeHidden();
  // The bill stays open, to be printed.
  await expect(pane.getByText('Paid', { exact: true }).first()).toBeVisible();
  await expect(pane.getByRole('button', { name: /^Collect/ })).toBeHidden();
  await expect(pane.getByRole('link', { name: /^OPD\// })).toHaveAttribute(
    'href',
    /^\/bills\/\d+$/
  );

  await page.goto('/dues?bill=999999999');
  await expect(page.getByText('Choose a bill to see it here.')).toBeVisible();
});
