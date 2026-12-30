import type { Locator, Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import { expectAccessible, expectOnScale } from './checks';
import {
  expect,
  expectNoSidewaysScroll,
  main,
  startAgain,
  startFor,
  test,
} from './fixtures';

test.use({ role: 'pharmacy' });

type Batch = {
  no: string;
  mfg?: string;
  expiry: string;
  mrp: string;
  packs: string;
  size?: string;
};

/** Through the screens: the first batch with the medicine, a second one as a delivery. */
async function addMedicine(page: Page, name: string, [first, second]: Batch[]) {
  const dialog = await openAddMedicine(page);
  await dialog.getByLabel('Name and strength').fill(name);
  await fillBatch(dialog, first!);
  await dialog.getByRole('button', { name: 'Add medicine' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  if (!second) return;

  await main(page)
    .getByRole('link', { name: /^Add stock/ })
    .click();
  // Its row is there already.
  await fillBatch(rowOf(page, name), second);
  await page.getByRole('button', { name: 'Add stock' }).click();
  await expect(page.getByRole('heading', { name: 'Stock added' })).toBeVisible();
  await main(page).getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

async function openAddMedicine(page: Page): Promise<Locator> {
  await page.goto('/pharmacy/medicines');
  await page.getByRole('button', { name: 'Add medicine' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add medicine' });
  await expect(dialog.getByLabel('Name and strength')).toBeFocused();
  return dialog;
}

/** On the medicine list, the rows left when this is typed in the search. */
async function findInList(page: Page, text: string): Promise<Locator> {
  await page.goto('/pharmacy/medicines');
  await page.getByLabel('Find a medicine').fill(text);
  return page.getByRole('table', { name: /^Medicines/ }).locator('tbody tr');
}

const rowOf = (page: Page, name: string) => page.getByRole('group', { name });
const nextMedicine = (page: Page) =>
  page.getByRole('combobox', { name: /^(Next medicine|Medicine)$/ });

async function pickNext(page: Page, name: string) {
  await nextMedicine(page).fill(name);
  await expect(page.getByRole('option', { name })).toBeVisible();
  await nextMedicine(page).press('Enter');
}

async function fillBatch(form: Locator, batch: Batch) {
  await form.getByLabel('Batch number').fill(batch.no);
  await form.getByLabel('Mfg. date').pressSequentially(batch.mfg ?? '0126');
  await form.getByLabel('Expiry').pressSequentially(batch.expiry);
  await form.getByLabel('Packs received').fill(batch.packs);
  if (batch.size) await form.getByLabel('Pack size').fill(batch.size);
  await form.getByLabel('Pack MRP').fill(batch.mrp);
}

/** Types into the box that has the focus, and goes on with Enter. */
async function typeInto(page: Page, label: string | RegExp, text: string) {
  await expect(page.locator(':is(input, select):focus')).toHaveAccessibleName(label);
  if (text) await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

/** On the sale screen: a new patient, so that no other test is in the way. */
async function registerPatient(page: Page, name: string) {
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  await dialog.getByLabel('Name', { exact: true }).fill(name);
  await dialog.getByText('Male', { exact: true }).click();
  await dialog.getByLabel('Age in years').fill('40');
  await dialog.getByRole('button', { name: /^Register/ }).click();
  await expect(dialog).toBeHidden();
}

const search = (page: Page) => nextMedicine(page);

/** Only with the keyboard: type, Enter, quantity, Enter. */
async function addLine(page: Page, name: string, qty: string) {
  await search(page).fill(name);
  await expect(page.getByRole('option', { name })).toBeVisible();
  await search(page).press('Enter');
  const box = page.getByLabel(`Quantity of ${name}`);
  await expect(box).toBeFocused();
  await box.fill(qty);
  await box.press('Enter');
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue('');
}

test('stock comes in by pack and is sold by the tablet', async ({ page, unique }) => {
  const name = unique('Dolo');
  await addMedicine(page, name, [
    { no: 'DL-1', expiry: '0299', mrp: '90', packs: '10', size: '15' },
  ]);
  await expect(page.getByText('150 tablets in stock')).toBeVisible();
  await expect(page.getByRole('row', { name: 'DL-1' })).toContainText('02/2099');

  await page.goto('/pharmacy/sale/new');
  await expect(
    page.getByRole('combobox', { name: 'Patient', exact: true })
  ).toBeFocused();
  await registerPatient(page, unique('Asha'));
  await expect(search(page)).toBeFocused();
  await addLine(page, name, '20');
  await expect(page.getByText('Batch DL-1, exp 02/2099')).toBeVisible();
  await expect(page.getByLabel('Amount received')).toHaveValue('120');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Make bill for ₹120' }).click();

  await expect(page.getByRole('heading', { name: /^Bill PH\// })).toBeVisible();
  await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Batch DL-1, Exp 02/2099')).toBeVisible();
  const billNo = (await page.getByRole('heading', { level: 1 }).innerText()).slice(5);
  // The next customer, from wherever the last one ended.
  await page.keyboard.press('Alt+n');
  await expect(page.getByRole('heading', { name: 'New sale', level: 1 })).toBeVisible();

  await page.goto('/pharmacy/bills');
  await expect(page.getByRole('row', { name: billNo })).toContainText('₹120');
  await page.goto('/pharmacy/medicines');
  await page.getByLabel('Find a medicine').fill(name);
  await expect(page.getByRole('row', { name })).toContainText('130 tablets');
});

test('a medicine is added with its first stock from the keyboard, batch by batch in the list', async ({
  page,
  unique,
}) => {
  const name = unique('Smoke Tab');
  const [year, month] = istDate().split('-').map(Number) as [number, number];
  const nextMonth = `${String((month % 12) + 1).padStart(2, '0')}/${month === 12 ? year + 1 : year}`;
  const dialog = await openAddMedicine(page);
  const type = (label: string | RegExp, text: string) => typeInto(page, label, text);
  await type('Name and strength', name);
  await type('Manufacturer (optional)', 'Example Pharma');
  await type('Counted in', '');
  await type('Running low at', '');
  await type('GST rate', '');
  await type('HSN code', '');
  await type(/^Schedule H1 medicine/, '');
  await type('Batch number', 'b1');
  await type('Mfg. date', nextMonth.replace('/', ''));
  await type('Expiry', '1299');
  await type('Packs received', '3');
  await type('Pack size', '');
  await type('Pack MRP (₹)', '120');
  await expect(dialog.getByText('= 30 tablets, ₹12 each')).toBeVisible();
  await type('Supplier (optional)', 'Example Traders');
  await expect(dialog.getByRole('button', { name: 'Add medicine' })).toBeFocused();
  await page.keyboard.press('Enter');

  // Refused, and nothing is saved.
  const mfgDate = dialog.getByLabel('Mfg. date');
  await expect(mfgDate).toHaveAccessibleDescription(
    'The manufacturing date is in the future.'
  );
  await expect(mfgDate).toBeFocused();
  await expect(mfgDate).toHaveValue(nextMonth);
  await expectNoSidewaysScroll(page);
  const other = await page.context().newPage();
  await expect(await findInList(other, name)).toHaveCount(0);
  await expect(other.getByText('No medicine or batch like this')).toBeVisible();
  await other.close();

  await mfgDate.fill('0126');
  await dialog.getByRole('button', { name: 'Add medicine' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(page.getByRole('row', { name: 'B1' })).toContainText('01/2026');

  const rows = await findInList(page, name);
  await expect(rows).toHaveCount(1);
  for (const text of ['B1', '01/2026', '12/2099', '₹120 for 10', '30 tablets']) {
    await expect(rows).toContainText(text);
  }
  await expectNoSidewaysScroll(page);
});

test('a new medicine says all that is missing beside its boxes', async ({ page }) => {
  const dialog = await openAddMedicine(page);
  // A bottle is not sold in tens.
  await expect(dialog.getByLabel('Pack size')).toHaveValue('10');
  await dialog.getByLabel('Counted in').selectOption('bottle');
  await expect(dialog.getByLabel('Pack size')).toHaveValue('1');
  await dialog.getByRole('button', { name: 'Add medicine' }).click();
  for (const [label, problem] of [
    ['Name and strength', 'Enter the name of the medicine.'],
    ['Batch number', 'Enter the batch number.'],
    ['Mfg. date', 'Enter the month and year, like 02/2025.'],
    ['Expiry', 'Enter the month and year, like 02/2027.'],
    ['Packs received', 'Enter a number from 1 to 9999.'],
  ] as const) {
    await expect(dialog.getByLabel(label)).toHaveAccessibleDescription(problem);
  }
  await expect(dialog.getByLabel('Name and strength')).toBeFocused();

  await expectAccessible(page);
  await expectOnScale(page);

  // Each stays until its box is changed.
  await dialog.getByLabel('Batch number').fill('B1');
  await expect(dialog.getByLabel('Batch number')).toHaveAccessibleDescription('');
  await expect(dialog.getByLabel('Expiry')).toHaveAttribute('aria-invalid', 'true');
});

test('a new medicine sent again after the answer was lost is added once', async ({
  page,
  unique,
}) => {
  const name = unique('Oncelol');
  const dialog = await openAddMedicine(page);
  await dialog.getByLabel('Name and strength').fill(name);
  await fillBatch(dialog, { no: 'ON-1', expiry: '0199', mrp: '50', packs: '2' });
  // The server saves it, but the connection breaks before its answer arrives.
  await page.route('**/pharmacy/medicines', async (route) => {
    await route.fetch({ maxRedirects: 0 });
    await route.abort();
  });
  const add = dialog.getByRole('button', { name: 'Add medicine' });
  await add.click();
  await expect(dialog.getByText('The server did not answer.')).toBeVisible();
  await page.unroute('**/pharmacy/medicines');
  await add.dblclick();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(page.getByText('20 tablets in stock')).toBeVisible();
  const rows = await findInList(page, name);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('20 tablets');
});

test('the medicine list has a row for each batch, and is searched by batch too', async ({
  page,
  unique,
}) => {
  const name = unique('Twobatch');
  const later = unique('TB').split(' ').at(-1)!.toUpperCase();
  await addMedicine(page, name, [
    { no: later, mfg: '0326', expiry: '1299', mrp: '40', packs: '5' },
    { no: 'EARLY', mfg: '0226', expiry: '0198', mrp: '35', packs: '1' },
  ]);
  const rows = await findInList(page, name);
  await expect(rows).toHaveCount(2);
  // Each is named, the next to sell first, and the total of both stands with the first.
  await expect(rows.nth(0)).toContainText(name);
  await expect(rows.nth(0)).toContainText('60 tablets in 2 batches');
  await expect(rows.nth(0)).toContainText(
    /EARLY.*02\/2026.*01\/2098.*₹35 for 10.*10 tab/
  );
  await expect(rows.nth(1)).toContainText(name);
  await expect(rows.nth(1)).toContainText(later);
  await expect(rows.nth(1)).toContainText(/03\/2026.*12\/2099.*₹40 for 10.*50 tab/);
  await expectNoSidewaysScroll(page);

  await page.getByLabel('Find a medicine').fill(later.toLowerCase());
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(name);
  await expect(rows).toContainText('60 tablets in 2 batches');
  await rows.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
});

test('the medicine list marks what has expired, is out of stock or runs low', async ({
  page,
}) => {
  const expired = await findInList(page, 'Cetirizine 10');
  await expect(expired).toContainText('01/2025Expired');
  await expect(expired).toContainText('Out of stock');
  const low = await findInList(page, 'Cough syrup');
  await expect(low).toContainText('Running low');
  await expect(low).toContainText('₹100 each');
  await expect(low).toContainText('5 bottles');
  await expect(low).not.toContainText('Out of stock');
});

test('the manufacturing date of a batch in stock is corrected', async ({
  page,
  unique,
}) => {
  await addMedicine(page, unique('Datol'), [
    { no: 'DT-1', mfg: '0126', expiry: '0299', mrp: '50', packs: '1' },
  ]);
  const row = page.getByRole('row', { name: 'DT-1' });
  await row.getByRole('button', { name: '01/2026' }).click();
  const dialog = page.getByRole('dialog', { name: 'Manufacturing date of batch DT-1' });
  const box = dialog.getByLabel('Mfg. date');
  await expect(box).toHaveValue('01/2026');
  await box.fill('03/2099');
  await box.press('Enter');
  await expect(box).toHaveAccessibleDescription(
    /The manufacturing date is after the expiry\.$/
  );
  await box.fill('');
  await box.pressSequentially('1225');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('12/2025');
  await expect(row).toContainText('02/2099');
});

test('a sale needs no mouse', async ({ page, unique }) => {
  const patient = unique('Tara');
  await page.goto('/pharmacy/sale/new');
  await registerPatient(page, patient);
  await page.goto('/pharmacy/sale/new');
  const patientBox = page.getByRole('combobox', { name: 'Patient', exact: true });
  await expect(patientBox).toBeFocused();
  await page.keyboard.type(patient);
  await expect(page.getByRole('option', { name: patient })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(search(page)).toBeFocused();
  await addLine(page, 'Paracetamol 500', '10');
  // On through the boxes to the money, where Enter makes the bill.
  const amount = page.getByLabel('Amount received');
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(amount).toBeFocused({ timeout: 50 });
  }).toPass({ intervals: [0] });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /^Bill PH\// })).toBeVisible();
});

test('starting a sale again leaves nothing of the customer before', async ({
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
    await expect(page.getByLabel(/^Quantity of/)).toHaveCount(0);
    await expect(page.getByLabel('Amount received')).toHaveCount(0);
    await expect(page.getByLabel('Discount (₹)')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Make bill', exact: true })
    ).toBeVisible();
  };
  await page.goto('/pharmacy/sale/new');
  await registerPatient(page, before);

  // The patient is in the address, and is not in the next one.
  await startFor(page, before, 'New sale');
  await addLine(page, 'Paracetamol 500', '20');
  await page.getByRole('button', { name: 'Add discount' }).click();
  await page.getByLabel('Discount (₹)').fill('30');
  await page.getByLabel('Reason for discount').fill('Regular');
  await page.getByLabel('Amount received').fill('111');
  await startAgain(page);
  await expectEmpty();

  // The patient was found by hand, so the address says nothing.
  await patientBox.fill(before);
  await page.getByRole('option', { name: before }).click();
  // The focus goes there by itself. Text sent in the moment before that would be lost.
  await expect(search(page)).toBeFocused();
  await addLine(page, 'Paracetamol 500', '20');
  await startAgain(page);
  await expectEmpty();

  // Nothing typed yet, so there is nothing to ask.
  await startFor(page, before, 'New sale');
  await page.keyboard.press('Alt+n');
  await expectEmpty();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await registerPatient(page, next);
  await addLine(page, 'Paracetamol 500', '10');
  await page.getByRole('button', { name: 'Make bill for ₹100' }).click();
  await expect(page.getByRole('heading', { name: /^Bill PH\// })).toBeVisible();
  await expect(main(page).getByRole('link', { name: next })).toBeVisible();
  await expect(main(page)).not.toContainText(before);
  await expect(main(page)).not.toContainText('Regular');
});

test('the total is right across batches with different prices', async ({
  page,
  unique,
}) => {
  const name = unique('Mixed');
  // Odd prices, so that every part of the sum is rounded. The later one comes in first.
  await addMedicine(page, name, [
    { no: 'NEW', expiry: '1299', mrp: '40', packs: '5', size: '7' },
    { no: 'OLD', expiry: '0198', mrp: '10', packs: '1', size: '3' },
  ]);
  await page.goto('/pharmacy/sale/new');
  await registerPatient(page, unique('Ravi'));
  await addLine(page, name, '8');
  await expect(page.getByText('3 from batch OLD, exp 01/2098')).toBeVisible();
  await expect(page.getByText('5 from batch NEW, exp 12/2099')).toBeVisible();
  // 10 + 28.57, less 1.50
  await page.getByRole('button', { name: 'Add discount' }).click();
  await page.getByLabel('Discount (₹)').fill('1.50');
  await page.getByLabel('Reason for discount').fill('Regular');
  await page.getByRole('button', { name: 'Make bill for ₹37' }).click();
  await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('row', { name: 'Batch OLD' })).toContainText('₹10');
  await expect(page.getByRole('row', { name: 'Batch NEW' })).toContainText('₹28.57');
});

test('a sale that lacks something says what', async ({ page, unique }) => {
  await page.goto('/pharmacy/sale/new');
  await page.getByRole('button', { name: 'Make bill' }).click();
  const patient = page.getByRole('combobox', { name: 'Patient', exact: true });
  await expect(patient).toHaveAccessibleDescription('Choose the patient.');
  await expect(patient).toBeFocused();
  await expect(search(page)).toHaveAccessibleDescription('Add at least one medicine.');

  await registerPatient(page, unique('Meena'));
  await search(page).fill('Cetirizine');
  await page.getByRole('option', { name: 'Cetirizine 10' }).click();
  await expect(search(page)).toHaveAccessibleDescription(
    'Cetirizine 10 is out of stock.'
  );

  await addLine(page, 'Cough syrup', '6');
  await expect(page.getByText('Add at least one medicine.')).toBeHidden();
  const quantity = page.getByLabel('Quantity of Cough syrup');
  await expect(quantity).toHaveAccessibleDescription('Only 5 bottles in stock.');
  await page.getByRole('button', { name: /^Make bill/ }).click();
  await expect(quantity).toBeFocused();
  await quantity.fill('');
  await page.getByRole('button', { name: 'Make bill' }).click();
  await expect(quantity).toHaveAccessibleDescription('Enter a number from 1 to 9999.');
  await page.getByRole('button', { name: 'Remove Cough syrup' }).click();
  await expect(quantity).toBeHidden();
});

test('a Schedule H1 medicine asks who prescribed it and is in the register', async ({
  page,
  unique,
}) => {
  const patient = unique('Kiran');
  await page.goto('/pharmacy/sale/new');
  await registerPatient(page, patient);
  await expect(page.getByLabel('Prescribed by')).toBeHidden();
  await addLine(page, 'Azithromycin 500', '3');
  await page.getByRole('button', { name: 'Make bill for ₹30' }).click();
  const doctor = page.getByLabel('Prescribed by');
  await expect(doctor).toHaveAccessibleDescription(
    /Azithromycin 500 is a Schedule H1 medicine/
  );
  await expect(doctor).toBeFocused();
  await doctor.selectOption('Another doctor');
  await page.getByRole('button', { name: 'Make bill for ₹30' }).click();
  // The law wants both in the register, and both have room.
  const outside = page.getByLabel("Doctor's name and address");
  await expect(outside).toBeFocused();
  await expect(outside).toHaveAccessibleDescription(/type the name and address/);
  const address =
    'Second Floor, Shanti Shopping Complex, near the Old Railway Station, Subhash Road, Dharampeth, Nagpur 440010';
  await outside.fill(`Dr A. Outside, ${address}`);
  await page.getByRole('button', { name: 'Make bill for ₹30' }).click();
  await expect(page.getByRole('heading', { name: /^Bill PH\// })).toBeVisible();

  await page.goto('/pharmacy/h1-register');
  const row = page.getByRole('row', { name: patient });
  await expect(row).toContainText(`Dr A. Outside, ${address}`);
  await expect(row).toContainText('3 tablets');
  await expectNoSidewaysScroll(page);
});

test('a bill for an admitted patient goes on the IPD account', async ({ page, unique }, {
  project,
}) => {
  await page.goto('/pharmacy/sale/new');
  await registerPatient(page, unique('Outdoor'));
  await addLine(page, 'Azithromycin 500', '10');
  await page.getByLabel('Prescribed by').selectOption('Dr Test One');
  await expect(page.getByLabel('Put on IPD account')).toBeHidden();

  await page.getByRole('button', { name: 'Change' }).click();
  const inPatient = `Ward Sample ${project.name}`;
  await page.getByRole('combobox', { name: 'Patient', exact: true }).fill(inPatient);
  await page.getByRole('option', { name: inPatient }).click();
  // By itself, as in the lab. It can also be paid at once.
  const onAccount = page.getByLabel('Put on IPD account');
  await expect(onAccount).toBeChecked();
  await expect(page.getByLabel('Amount received')).toBeHidden();
  await onAccount.uncheck();
  await expect(page.getByLabel('Amount received')).toHaveValue('100');
  await expect(page.getByRole('button', { name: 'Make bill for ₹100' })).toBeVisible();
  await onAccount.check();
  await page.getByRole('button', { name: 'Put ₹100 on IPD account' }).click();
  await expect(page.getByText('It is paid at discharge.')).toBeVisible();
});

test('a sale waits until it is known whether the patient is admitted', async ({ page }, {
  project,
}) => {
  const inPatient = `Ward Sample ${project.name}`;
  const pick = async () => {
    await page.getByRole('combobox', { name: 'Patient', exact: true }).fill(inPatient);
    await page.getByRole('option', { name: inPatient }).click();
  };
  const onAccount = page.getByLabel('Put on IPD account');
  const amount = page.getByLabel('Amount received');
  await page.goto('/pharmacy/sale/new');
  await addLine(page, 'Paracetamol 500', '10');
  await expect(amount).toHaveValue('100');

  const { promise: mayAnswer, resolve: letAnswer } = Promise.withResolvers<void>();
  await page.route('**/pharmacy/sale/new', async (route) => {
    if (route.request().method() === 'POST') await mayAnswer;
    await route.continue();
  });
  await pick();
  await expect(page.getByRole('button', { name: 'One moment…' })).toBeDisabled();
  await expect(amount).toBeHidden();
  letAnswer();
  await expect(onAccount).toBeChecked();
  await onAccount.uncheck();
  await expect(amount).toHaveValue('100');

  // What was chosen for one patient is not chosen for the next.
  await page.getByRole('button', { name: 'Change' }).click();
  await pick();
  await expect(onAccount).toBeChecked();

  await page.unrouteAll({ behavior: 'wait' });
  await page.route('**/pharmacy/sale/new', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue()
  );
  await page.getByRole('button', { name: 'Change' }).click();
  await pick();
  await expect(
    page.getByText('Could not check whether this patient is admitted.')
  ).toBeVisible();
  await expect(onAccount).toBeHidden();
  await expect(page.getByRole('button', { name: 'Make bill for ₹100' })).toBeEnabled();
});

test('a price that changed meanwhile is shown before the bill is made', async ({
  page,
  openAs,
  unique,
}) => {
  const name = unique('Shared');
  await addMedicine(page, name, [
    { no: 'CHEAP', expiry: '0198', mrp: '50', packs: '1' },
    { no: 'DEAR', expiry: '0199', mrp: '100', packs: '1' },
  ]);
  const other = await openAs('pharmacy');
  for (const [i, window] of [page, other].entries()) {
    await window.goto('/pharmacy/sale/new');
    await registerPatient(window, unique(`Buyer ${'AB'[i]}`));
    await addLine(window, name, '10');
  }
  await other.getByRole('button', { name: 'Make bill for ₹50' }).click();
  await expect(other.getByRole('heading', { name: /^Bill PH\// })).toBeVisible();

  await page.getByRole('button', { name: 'Make bill for ₹50' }).click();
  await expect(page.getByText('The stock has just changed')).toBeVisible();
  await page.getByRole('button', { name: 'Make bill for ₹100' }).click();
  await expect(page.getByRole('heading', { name: /^Bill PH\// })).toBeVisible();
});

test('stock is corrected with a reason', async ({ page, unique }) => {
  await addMedicine(page, unique('Broken'), [
    { no: 'BR-1', expiry: '0199', mrp: '100', packs: '2' },
  ]);
  await page.getByRole('button', { name: 'Correct stock of batch BR-1' }).click();
  const dialog = page.getByRole('dialog', { name: 'Correct stock of batch BR-1' });
  await dialog.getByLabel('How many').fill('21');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByLabel('Reason')).toHaveAccessibleDescription(
    'Write the reason.'
  );
  await dialog.getByLabel('Reason').fill('Broken strip');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByLabel('How many')).toHaveAccessibleDescription(
    'This batch has only 20.'
  );
  await dialog.getByLabel('How many').fill('4');
  await expect(dialog.getByText('Leaves 16 tablets.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('16 tablets in stock')).toBeVisible();
});

test('a delivery without a medicine says what to do, and a long batch number shows in full', async ({
  page,
}) => {
  await page.goto('/pharmacy/stock-in');
  await page.getByRole('button', { name: 'Add stock' }).click();
  await expect(page.getByText('Choose at least one medicine.')).toBeVisible();

  const batch = (await openAddMedicine(page)).getByLabel('Batch number');
  await batch.fill('WWMMWWMM1234567');
  expect(
    await batch.evaluate((box) => box.scrollWidth - box.clientWidth)
  ).toBeLessThanOrEqual(0);
});

test('a delivery is entered with the keyboard and saved in one go', async ({
  page,
  unique,
}) => {
  const [first, second] = [unique('Amlo'), unique('Bena')];
  const supplier = unique('City Drug House');
  const type = (label: string, text: string) => typeInto(page, label, text);
  const addNew = async (name: string) => {
    await nextMedicine(page).fill(name);
    await expect(page.getByText('Not on the list yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Add medicine' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add medicine' });
    await expect(dialog.getByLabel('Name and strength')).toHaveValue(name);
    await dialog.getByLabel('Name and strength').press('Enter');
    await expect(dialog).toBeHidden();
  };

  await page.goto('/pharmacy');
  await page.getByRole('link', { name: 'Add stock' }).click();
  await type('Supplier (optional)', supplier);
  await expect(nextMedicine(page)).toBeFocused();
  await addNew(first);
  await type('Batch number', 'am1');
  await type('Mfg. date', '0126');
  await type('Expiry', '022099');
  await type('Packs received', '10');
  await type('Pack size', '15');
  await type('Pack MRP (₹)', '90');
  await expect(rowOf(page, first)).toContainText('= 150 tablets, ₹6 each');
  await expect(nextMedicine(page)).toBeFocused();

  // The second row is wrong twice, and nothing is saved.
  await addNew(second);
  await type('Batch number', 'BN1');
  await type('Mfg. date', '');
  await type('Expiry', '1320');
  await type('Packs received', '');
  await type('Pack size', '');
  await type('Pack MRP (₹)', '40');
  await page.getByRole('button', { name: 'Add stock' }).click();
  const mfgDate = rowOf(page, second).getByLabel('Mfg. date');
  const expiry = rowOf(page, second).getByLabel('Expiry');
  const packs = rowOf(page, second).getByLabel('Packs received');
  await expect(mfgDate).toBeFocused();
  await expect(mfgDate).toHaveAccessibleDescription(
    'Enter the month and year, like 02/2025.'
  );
  await expect(expiry).toHaveAccessibleDescription(
    'Enter the month and year, like 02/2027.'
  );
  await expect(packs).toHaveAccessibleDescription('Enter a number from 1 to 9999.');
  await expect(rowOf(page, first).locator('[aria-invalid]')).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await mfgDate.fill('01/20');
  await expiry.fill('12/20');
  await expect(expiry).toHaveAccessibleDescription('');
  await expect(packs).toHaveAccessibleDescription('Enter a number from 1 to 9999.');
  await packs.fill('4');
  await page.getByRole('button', { name: 'Add stock' }).click();
  await expect(expiry).toHaveAccessibleDescription('This stock has already expired.');
  await expect(expiry).toHaveValue('12/2020');
  await expiry.fill('1299');
  await page.getByRole('button', { name: 'Add stock' }).click();
  await expect(page.getByRole('row', { name: first })).toContainText('150 tablets');
  await expect(page.getByRole('row', { name: second })).toContainText('40 tablets');
  await expectNoSidewaysScroll(page);

  // Next time the pack and the price are there; what differs from the same batch is caught.
  await page.getByRole('button', { name: 'Enter another delivery' }).click();
  await expect(rowOf(page, first)).toBeHidden();
  await pickNext(page, first);
  const mrp = rowOf(page, first).getByLabel('Pack MRP');
  await type('Batch number', 'AM1');
  await type('Mfg. date', '0226');
  await type('Expiry', '0299');
  await type('Packs received', '2');
  await expect(rowOf(page, first).getByLabel('Pack size')).toHaveValue('15');
  await type('Pack size', '');
  await expect(mrp).toHaveValue('90');
  await type('Pack MRP (₹)', '95');
  await page.getByRole('button', { name: 'Add stock' }).click();
  const mfgAgain = rowOf(page, first).getByLabel('Mfg. date');
  await expect(mfgAgain).toHaveAccessibleDescription(
    'Batch AM1 is already in stock with manufacturing date 01/2026. Check the pack.'
  );
  await mfgAgain.fill('01/2026');
  await page.getByRole('button', { name: 'Add stock' }).click();
  await expect(mrp).toHaveAccessibleDescription(
    'Batch AM1 is already in stock with MRP ₹90. Check the pack.'
  );
  await mrp.fill('90');
  await page.getByRole('button', { name: 'Add stock' }).click();
  await main(page).getByRole('link', { name: first }).click();
  await expect(page.getByText('180 tablets in stock')).toBeVisible();
  await expect(page.getByRole('row', { name: 'AM1' })).toContainText(supplier);
});

test('a delivery sent again after the answer was lost is added once', async ({
  page,
  unique,
}) => {
  const name = unique('Twice');
  await addMedicine(page, name, [{ no: 'TW-1', expiry: '0199', mrp: '50', packs: '1' }]);
  await page.goto('/pharmacy/stock-in');
  await pickNext(page, name);
  await fillBatch(rowOf(page, name), {
    ...{ no: 'TW-2', expiry: '0199', mrp: '50', packs: '3' },
  });
  // The server saves it, but the connection breaks before its answer arrives.
  await page.route('**/pharmacy/stock-in', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.getByRole('button', { name: 'Add stock' }).click();
  await expect(page.getByText('The server did not answer.')).toBeVisible();
  await page.unroute('**/pharmacy/stock-in');
  await page.getByRole('button', { name: 'Add stock' }).click();
  await expect(page.getByRole('row', { name })).toContainText('30 tablets');
  await main(page).getByRole('link', { name }).click();
  await expect(page.getByText('40 tablets in stock')).toBeVisible();
});

test('packs are shown and added beside the units', async ({ page, unique }) => {
  const name = unique('Strip');
  await addMedicine(page, name, [
    { no: 'ST-1', expiry: '0199', mrp: '50', packs: '3', size: '10' },
  ]);
  await page.goto('/pharmacy/sale/new');
  await addLine(page, name, '15');
  const line = page.getByRole('listitem').filter({ hasText: name });
  await expect(line).toContainText('= 1 pack of 10 + 5 tablets');
  await line.getByLabel(`Quantity of ${name}`).fill('');
  await line.getByRole('button', { name: '+1 pack' }).click();
  await line.getByRole('button', { name: '+1 pack' }).click();
  await expect(line.getByLabel(`Quantity of ${name}`)).toHaveValue('20');
  await expect(line).toContainText('= 2 packs of 10');
  await expect(line).toContainText('₹100');
});

test('the alerts show what runs low and what has expired', async ({ page }) => {
  await page.goto('/pharmacy');
  const low = page.getByRole('table', { name: 'Medicines running low' });
  await expect(low.getByRole('row', { name: 'Cough syrup' })).toBeVisible();
  const expiring = page.getByRole('table', { name: /^Batches that expire/ });
  await expect(expiring.getByRole('row', { name: 'Cetirizine 10' })).toContainText(
    'Expired'
  );
  await expect(page.getByRole('link', { name: 'Alerts' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expectNoSidewaysScroll(page);
});

test('a medicine with a very long name shows all of it', async ({ page, unique }) => {
  const name = unique('Amoxicillin and Potassium Clavulanate 625 Extended Release');
  await addMedicine(page, name, [{ no: 'LN-1', expiry: '0199', mrp: '50', packs: '1' }]);
  const title = page.getByRole('heading', { name, level: 1 });
  await expect(title).toHaveCSS('text-overflow', 'clip');
  expect(
    await title.evaluate((box) => box.scrollWidth - box.clientWidth)
  ).toBeLessThanOrEqual(0);
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'Back to the medicines' }).click();
  await expect(page.getByRole('heading', { name: 'Medicines', level: 1 })).toBeVisible();
});

test('everyone who sells has "New sale" once on the pharmacy pages', async ({
  page,
  openAs,
}) => {
  const owner = await openAs('owner');
  for (const path of ['/pharmacy', '/pharmacy/bills']) {
    await page.goto(path);
    await expect(main(page).getByRole('link', { name: 'New sale' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'New sale' })).toHaveCount(1);
    await owner.goto(path);
    await expect(main(owner).getByRole('link', { name: 'New sale' })).toBeVisible();
    await expect(owner.getByRole('link', { name: 'New sale' })).toHaveCount(1);
  }
});

test('the front desk sees the bills but cannot sell', async ({ openAs }) => {
  const desk = await openAs('front_desk');
  await desk.goto('/pharmacy/bills');
  await expect(desk.getByRole('heading', { name: 'Pharmacy bills' })).toBeVisible();
  await expect(desk.getByRole('link', { name: 'New sale' })).toBeHidden();
  await desk.goto('/pharmacy/sale/new');
  await expect(desk.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
  await desk.goto('/pharmacy/stock-in');
  await expect(desk.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
  for (const route of ['search', 'for-delivery']) {
    const response = await desk.request.post(`/api/medicines/${route}`, {
      data: { q: 'para' },
    });
    expect(response.status()).toBe(403);
  }
});
