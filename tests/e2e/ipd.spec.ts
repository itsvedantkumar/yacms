import type { Locator, Page } from '@playwright/test';
import { formatDay } from '../../src/components/format';
import { istDate } from '../../src/domain/dates';
import { expect, expectNoSidewaysScroll, test } from './fixtures';

test.use({ role: 'front_desk' });

/** The amount next to a label in the money box, such as "Balance due". */
const amountOf = (page: Page, label: string) =>
  page.locator(`main p:has(> span:text-is("${label}"))`).locator('span').last();

/** Registers someone on the "Admit patient" screen and ends on the new stay. */
async function admit(page: Page, name: string) {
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

/** The line above the charges of each day, with their sum; the latest day comes first. */
const daySums = (page: Page) =>
  page
    .getByRole('table', { name: 'Charges' })
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader') });

async function addCharge(page: Page, service: RegExp, qty = '1') {
  const services = page.getByLabel('Service');
  const option = services.locator('option').filter({ hasText: service });
  await services.selectOption((await option.getAttribute('value'))!);
  await page.getByLabel('Quantity').fill(qty);
  await page.getByLabel('Quantity').press('Enter');
  await expect(page.getByText(/^Added: /)).toBeVisible();
}

async function takeDeposit(page: Page, rupees: string) {
  await page.getByRole('button', { name: 'Take deposit' }).click();
  const dialog = page.getByRole('dialog', { name: 'Take deposit' });
  await dialog.getByLabel('Amount received').fill(rupees);
  await dialog.getByRole('button', { name: 'Take deposit' }).click();
  await expect(dialog).toBeHidden();
}

test('a stay starts at its top on a small phone, ready for a charge', async ({
  page,
  seeded,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto(`/ipd/${seeded.roundStay}`);
  await expect(page.getByLabel('Service')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a stay from admission to the final bill', async ({ page, unique }) => {
  test.slow();
  const name = unique('Sunita');
  await admit(page, name);
  await expect(page.getByText('Admitted now', { exact: true })).toBeVisible();

  // One charge after the other, without leaving the keyboard.
  await expect(page.getByLabel('Service')).toBeFocused();
  await addCharge(page, /^Room/, '2');
  await expect(page.getByLabel('Service')).toBeFocused();
  await expect(page.getByLabel('Quantity')).toHaveValue('1');
  await expect(amountOf(page, 'Total so far')).toHaveText('₹3,000');
  await addCharge(page, /^Doctor visit/);
  await expect(
    page.getByRole('cell', { name: /Doctor visit, Dr Test Two/ })
  ).toBeVisible();

  await page.getByLabel('Service').selectOption('Other item');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByLabel('Amount')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('What it is for').fill('Ambulance');
  await page.getByLabel('Amount').fill('800');
  await page.getByLabel('Amount').press('Enter');
  await expect(amountOf(page, 'Total so far')).toHaveText('₹4,500');

  const ambulance = page.getByRole('row', { name: /Ambulance/ });
  await ambulance.getByRole('button', { name: 'Remove' }).click();
  const remove = page.getByRole('dialog', { name: 'Remove this charge?' });
  await remove.getByRole('button', { name: 'Remove charge' }).click();
  await expect(remove.getByLabel('Reason')).toHaveAccessibleDescription(
    'Write the reason.'
  );
  await remove.getByLabel('Reason').fill('Came by taxi');
  await remove.getByRole('button', { name: 'Remove charge' }).click();
  await expect(ambulance.getByText(/^Removed by .+: Came by taxi$/)).toBeVisible();
  await expect(ambulance.getByRole('button', { name: 'Remove' })).toBeHidden();
  await expect(amountOf(page, 'Total so far')).toHaveText('₹3,700');
  await expect(daySums(page)).toHaveText([/₹3,700$/]);

  await takeDeposit(page, '1000');
  await expect(amountOf(page, 'To pay so far')).toHaveText('₹2,700');
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name: 'Print interim bill' }).click();
  const paper = page.getByRole('article');
  await expect(paper).toContainText('This is not the final bill.');
  await expect(paper).toContainText('Total so far₹3,700');
  await expect(paper).toContainText('To pay so far₹2,700');
  await expect(paper).not.toContainText('Ambulance');
  await expectNoSidewaysScroll(page);
  // What every further sheet begins with, on paper only.
  const everySheet = paper.locator('thead').first();
  await expect(everySheet).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(everySheet).toHaveCSS('display', 'table-header-group');
  await expect(everySheet).toContainText(/Interim bill, ADM\//);
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('link', { name: 'Back' }).click();

  await page.getByRole('link', { name: 'Discharge' }).click();
  await expect(page.getByRole('heading', { name: `Discharge ${name}` })).toBeVisible();
  await page.getByRole('button', { name: 'Add discount' }).click();
  await page.getByLabel('Discount (₹)').fill('200');
  await expect(amountOf(page, 'Balance due')).toHaveText('₹2,500');
  await page.getByLabel('Amount received').fill('2501');
  const submit = page.getByRole('button', { name: 'Discharge and make final bill' });
  await submit.click();
  await expect(page.getByLabel('Reason for discount')).toHaveAccessibleDescription(
    'Write the reason for the discount.'
  );
  await page.getByLabel('Reason for discount').fill('Long stay');
  await submit.click();
  await expect(page.getByLabel('Amount received')).toHaveAccessibleDescription(
    'Amount is more than the balance due (₹2,500).'
  );
  await page.getByLabel('Amount received').fill('1500');
  await submit.click();

  await expect(page.getByRole('heading', { name: /^Bill IPD\// })).toBeVisible();
  await expect(amountOf(page, 'Paid')).toHaveText('₹2,500');
  await expect(amountOf(page, 'Balance due')).toHaveText('₹1,000');
  await page.getByRole('link', { name: 'Print' }).click();
  await expect(paper).toContainText('Discharged on');
  await expect(paper).toContainText(`Room, one day ${formatDay(istDate())}`);

  await page.goto('/ipd');
  const row = page
    .getByRole('table', { name: 'Recently discharged' })
    .getByRole('row', { name });
  await expect(row).toContainText('Part paid');
  await row.getByRole('link', { name }).click();
  await expect(page.getByText('Discharged', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Open final bill' })).toBeVisible();

  // What is left is collected on the stay, without opening the bill.
  const collect = page.getByRole('button', { name: 'Collect ₹1,000' });
  await collect.click();
  const collecting = page.getByRole('dialog', { name: `Collect from ${name}` });
  await collecting.getByRole('button', { name: 'Collect ₹1,000' }).click();
  await expect(collecting).toBeHidden();
  await expect(page.locator('[data-toast]')).toContainText(
    `₹1,000 collected from ${name}, Cash.`
  );
  await expect(amountOf(page, 'Paid')).toHaveText('₹3,500');
  await expect(amountOf(page, 'Balance due')).toHaveText('₹0');
  await expect(collect).toHaveCount(0);
});

test('the charges of yesterday are added again, less what is unticked', async ({
  page,
  seeded,
}) => {
  await page.goto(`/ipd/${seeded.roundStay}`);
  await page.getByRole('button', { name: 'Add yesterday’s charges again' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(3);
  // Nursing cost less yesterday.
  await expect(dialog.getByRole('button', { name: /^Add 3/ })).toHaveText(
    'Add 3 charges, ₹2,700'
  );
  await dialog.getByRole('checkbox', { name: /^Doctor visit/ }).uncheck();
  await expectNoSidewaysScroll(page);
  await dialog.getByRole('button', { name: 'Add 2 charges, ₹2,000' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Added 2 charges, ₹2,000.')).toBeVisible();
  await expect(amountOf(page, 'Total so far')).toHaveText('₹4,600');
  await expect(daySums(page)).toHaveText([/₹2,000$/, /₹2,600$/]);

  // The one that is left is still offered; the others are marked.
  await page.getByRole('button', { name: 'Add yesterday’s charges again' }).click();
  await expect(dialog.getByText('Already added today')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Add 1 charge, ₹700' }).click();
  await expect(page.getByText('Added 1 charge, ₹700.')).toBeVisible();
  await expect(page.getByRole('button', { name: /charges again$/ })).toBeHidden();

  await page.getByRole('link', { name: 'Discharge' }).click();
  await expect(page.getByText('Days admitted: 4.')).toBeVisible();
  const rooms = page.getByRole('row', { name: /^Room/ });
  await expect(rooms).toHaveCount(2);
  await expect(rooms.last()).toContainText('2 in all');
  await expectNoSidewaysScroll(page);
});

test('the room, doctor and attendant can be corrected until discharge', async ({
  page,
  unique,
}) => {
  await admit(page, unique('Padma'));
  const stay = page.url();
  // The ID below the name leads to the patient.
  await expect(
    page.locator('[data-shell=title]').getByRole('link', { name: /^[A-Z]+-\d+$/ })
  ).toHaveAttribute('href', /^\/patients\/\d+$/);
  await page.getByRole('button', { name: 'Edit stay' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit stay' });
  await expect(dialog.getByLabel('Room or bed')).toHaveValue('Room 5');
  await dialog
    .getByLabel('Doctor')
    .selectOption({ label: 'Dr Test One, General Medicine' });
  await dialog.getByLabel('Room or bed').fill('Room 9');
  await dialog.getByLabel('Attendant’s name').fill('Vijay');
  await dialog.getByLabel('Attendant’s phone').fill('12345');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByLabel('Attendant’s phone')).toHaveAccessibleDescription(
    /10-digit mobile number/
  );
  await dialog.getByLabel('Attendant’s phone').fill('98765 43210');
  await dialog.getByLabel('Attendant’s phone').press('Enter');
  await expect(dialog).toBeHidden();
  const about = page.getByRole('main').locator('dl').first();
  await expect(about).toContainText('Dr Test One');
  await expect(about).toContainText('Room 9');
  await expect(about).toContainText('Vijay, 9876543210');

  await addCharge(page, /^Nursing/);
  await page.getByRole('link', { name: 'Discharge' }).click();
  await page.getByRole('button', { name: 'Discharge and make final bill' }).click();
  await expect(page.getByRole('heading', { name: /^Bill IPD\// })).toBeVisible();
  await page.goto(stay);
  await expect(page.getByText('Discharged', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit stay' })).toBeHidden();
});

test('on a small screen the balance is above the charges and leads to the money', async ({
  page,
  unique,
}) => {
  await admit(page, unique('Usha'));
  await addCharge(page, /^Room/, '2');
  const deposit = page.getByRole('button', { name: 'Take deposit' });
  const toMoney = page.getByRole('link', { name: 'To pay so far ₹3,000' });

  await page.setViewportSize({ width: 393, height: 700 });
  await expect(deposit).not.toBeInViewport();
  await toMoney.click();
  await expect(deposit).toBeInViewport();

  // Beside the charges the money is always in view.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(toMoney).toBeHidden();
  await expect(deposit).toBeInViewport();
});

test('what a patient still owes is shown before admitting', async ({ page, seeded }) => {
  await page.goto(`/bills/${seeded.partPaid}`);
  const link = page.getByRole('main').locator('a[href^="/patients/"]');
  const patientId = (await link.getAttribute('href'))!.split('/').pop();
  await page.goto(`/ipd/new?patient=${patientId}`);
  await expect(page.getByText(/^Old balance: ₹/)).toBeVisible();
});

test('deposits above the total are a refund, and cancelling reopens the stay', async ({
  page,
  openAs,
  unique,
}) => {
  test.slow();
  const name = unique('Mohan');
  await admit(page, name);
  const stay = page.url();
  await page.goto(`${stay}/discharge`);
  await expect(page.getByText('There is nothing to bill yet')).toBeVisible();
  await page.getByRole('link', { name: 'Back to charges' }).click();

  await addCharge(page, /^Nursing/);
  await takeDeposit(page, '2000');
  await expect(amountOf(page, 'Deposit left')).toHaveText('₹1,500');
  await expect(page.getByRole('button', { name: 'Refund deposit' })).toBeHidden();

  // In the list, money of the patient is not mixed with money to pay.
  await page.goto('/ipd');
  const inList = page
    .getByRole('table', { name: 'Admitted patients' })
    .getByRole('row', { name });
  await expect(inList.locator('[data-label="Deposit left"]')).toHaveText('₹1,500');
  await expect(inList.locator('[data-label="To pay"]')).toHaveText('');
  await inList.getByRole('link', { name }).click();

  await page.getByRole('link', { name: 'Discharge', exact: true }).click();
  await expect(amountOf(page, 'Refund due')).toHaveText('₹1,500');
  await expect(page.getByLabel('Amount received')).toBeHidden();
  await page.getByRole('button', { name: 'Discharge and make final bill' }).click();
  await expect(page.getByRole('heading', { name: /^Bill IPD\// })).toBeVisible();
  await expect(page.getByText('Refund due', { exact: true }).first()).toBeVisible();

  const owner = await openAs('owner');
  await owner.goto(page.url());
  await owner.getByRole('button', { name: 'Cancel bill' }).click();
  const cancel = owner.getByRole('dialog', { name: /^Cancel bill/ });
  await cancel.getByLabel('Reason').fill('Charge missing');
  await cancel.getByRole('button', { name: 'Cancel this bill' }).click();
  await expect(owner.getByText('Reason: Charge missing')).toBeVisible();

  await owner.goto(stay);
  await expect(owner.getByText('Admitted now', { exact: true })).toBeVisible();
  await owner.getByRole('button', { name: 'Refund deposit' }).click();
  const refund = owner.getByRole('dialog', { name: 'Refund deposit' });
  await expect(refund.getByLabel('Amount given back')).toHaveValue('1500');
  await refund.getByLabel('Reason').fill('Paid too much');
  await refund.getByRole('button', { name: 'Refund money' }).click();
  await expect(refund).toBeHidden();
  await expect(amountOf(owner, 'To pay so far')).toHaveText('₹0');
});

test('on a phone the balance comes before the button that discharges', async ({
  page,
  unique,
}) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await admit(page, unique('Usha'));
  for (const service of [/^Room/, /^Nursing/, /^IV fluids/, /^Oxygen/]) {
    await addCharge(page, service);
  }
  await page.goto(`${page.url()}/discharge`);
  const submit = page.getByRole('button', { name: 'Discharge and make final bill' });
  await expect(submit).toBeEnabled();
  await expect(submit).not.toBeInViewport();
  // Says how much at once, and goes there.
  await page.getByRole('link', { name: /^Balance due ₹2,650/ }).click();
  const total = page.getByRole('region', { name: 'Money' }).getByText('₹2,650').first();
  await expect(total).toBeInViewport();
  const y = async (part: Locator) => (await part.boundingBox())!.y;
  const amount = page.getByLabel('Amount received');
  expect(await y(total)).toBeLessThan(await y(amount));
  expect(await y(amount)).toBeLessThan(await y(submit));
});

test('someone who is admitted cannot be admitted again', async ({ page, unique }) => {
  const name = unique('Kamala');
  await admit(page, name);
  const stay = page.url();
  await page.goto('/ipd/new');
  await page.getByRole('button', { name: 'Admit patient' }).click();
  await expect(
    page.getByRole('combobox', { name: 'Patient', exact: true })
  ).toHaveAccessibleDescription('Choose the patient.');
  await page.getByRole('combobox', { name: 'Patient', exact: true }).fill(name);
  await page.getByRole('option', { name }).click();
  await expect(page.getByText('This patient is already admitted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Admit patient' })).toBeHidden();
  await page.getByRole('link', { name: 'Open the stay' }).click();
  await expect(page).toHaveURL(stay);
});

test('pharmacy sees who is admitted, but no money', async ({ page, openAs, unique }) => {
  const name = unique('Leela');
  await admit(page, name);
  await page.goto('/ipd');
  const admitted = page.getByRole('table', { name: 'Admitted patients' });
  await expect(admitted.getByRole('row', { name })).toContainText('₹0');

  const pharmacy = await openAs('pharmacy');
  await pharmacy.goto('/ipd');
  const row = pharmacy.getByRole('row', { name });
  await expect(row).toContainText('Room 5');
  await expect(row).not.toContainText('₹');
  await expect(pharmacy.getByRole('link', { name: 'Admit patient' })).toBeHidden();
  await expect(row.getByRole('link')).toHaveCount(0);
});
