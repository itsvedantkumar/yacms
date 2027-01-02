import type { Locator, Page } from '@playwright/test';
import { expectAccessible, expectOnScale, expectWholeAmounts } from './checks';
import { expect, expectNoSidewaysScroll, main, test } from './fixtures';
import { addCharge, admit, amountOf } from './stays';

test.use({ role: 'front_desk' });

/** Stays in the page when it is hidden on paper, unlike what is found by its role. */
const splitOf = (page: Page) => main(page).locator('section[aria-label="Payout split"]');
const SURGEON = 'Surgeon, Dr Test One';

/** A charge that is on no price list, for the whole operation. */
async function addOperation(page: Page) {
  await page.getByLabel('Service').selectOption('Other item');
  await page.getByLabel('What it is for').fill('Operation');
  await page.getByLabel('Amount').fill('45000');
  await page.getByLabel('Amount').press('Enter');
  await expect(amountOf(page, 'Total so far')).toHaveText('₹45,000');
}

async function openDialog(page: Page): Promise<Locator> {
  await splitOf(page).getByRole('button', { name: 'Add payout split' }).click();
  return page.getByRole('dialog', { name: 'Payout split', exact: true });
}

const rowOf = (dialog: Locator, n: number) =>
  dialog.getByRole('group', { name: `Row ${n}`, exact: true });

/** The amount next to a label in the window. */
const lineOf = (dialog: Locator, label: string) =>
  dialog.locator(`p:has(> span:text-is("${label}"))`).locator('span').last();

type Typed = { head: string; doctor?: string; amount: string };

/** From the first row on, adding those that are not there yet. */
async function fillRows(dialog: Locator, rows: Typed[]) {
  for (const [i, { head, doctor, amount }] of rows.entries()) {
    const row = rowOf(dialog, i + 1);
    if (i > 0) {
      await dialog.getByRole('button', { name: 'Add a row' }).click();
      await expect(row.getByLabel('Head')).toBeFocused();
    }
    await row.getByLabel('Head').selectOption({ label: head });
    if (doctor) await row.getByLabel('Doctor').selectOption({ label: doctor });
    await row.getByLabel('Amount').fill(amount);
  }
}

const save = (dialog: Locator) =>
  dialog.getByRole('button', { name: 'Save payout split' }).click();

/** Rs 28,000 in three rows. */
const THREE_ROWS: Typed[] = [
  { head: 'Surgeon', doctor: 'Dr Test One', amount: '20000' },
  { head: 'Anaesthetist', amount: '5000' },
  { head: 'Instrument rental', amount: '3000' },
];

test('the desk shares out the bill of a stay, and no more than the bill', async ({
  page,
  unique,
}) => {
  test.slow();
  await admit(page, unique('Savita'));
  const stay = page.url();
  // Nothing is charged, so there is nothing to share out.
  await expect(splitOf(page)).toHaveCount(0);
  await addOperation(page);

  const dialog = await openDialog(page);
  const first = rowOf(dialog, 1);
  await expect(first.getByLabel('Head')).toBeFocused();
  await expect(first.getByLabel('Doctor')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  await first.getByLabel('Amount').fill('30000');
  await save(dialog);
  await expect(first.getByLabel('Head')).toHaveAccessibleDescription('Choose the head.');
  await first.getByLabel('Head').selectOption({ label: 'Surgeon' });
  await save(dialog);
  await expect(first.getByLabel('Doctor')).toHaveAccessibleDescription(
    'Choose the doctor.'
  );

  await fillRows(dialog, [
    { head: 'Surgeon', doctor: 'Dr Test One', amount: '30000' },
    { head: 'Anaesthetist', amount: '15000' },
    { head: 'Instrument rental', amount: '10000' },
  ]);
  await expect(lineOf(dialog, 'Total so far')).toHaveText('₹45,000');
  await expect(lineOf(dialog, 'Rows')).toHaveText('₹55,000');
  await expect(
    dialog.getByText('The rows are ₹10,000 more than the total so far.')
  ).toBeVisible();
  await save(dialog);
  await expect(dialog.getByRole('alert')).toHaveText(
    'The rows add up to ₹55,000. That is more than the total so far of ₹45,000.'
  );
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  expect(await dialog.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
  await expectOnScale(page);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('dialog[open]')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  // What was typed and given up is gone, and nothing of it was saved.
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await expect(dialog).toBeHidden();
  await openDialog(page);
  await expect(dialog.getByRole('group')).toHaveCount(1);
  await expect(first.getByLabel('Head')).toHaveValue('');
  await expect(first.getByLabel('Amount')).toHaveValue('');

  await fillRows(dialog, THREE_ROWS);
  // One row too many goes again, and the next one can be added at once.
  await dialog.getByRole('button', { name: 'Add a row' }).click();
  await dialog.getByRole('button', { name: 'Remove row 4' }).click();
  await expect(rowOf(dialog, 4)).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Add a row' })).toBeFocused();
  await expect(lineOf(dialog, 'Example Clinic')).toHaveText('₹17,000');
  await expect(dialog).toContainText('After saving, only the owner can change it.');
  await save(dialog);
  await expect(dialog).toBeHidden();

  await expect(amountOf(page, SURGEON)).toHaveText('₹20,000');
  await expect(amountOf(page, 'Anaesthetist')).toHaveText('₹5,000');
  await expect(amountOf(page, 'Instrument rental')).toHaveText('₹3,000');
  await expect(amountOf(page, 'Example Clinic')).toHaveText('₹17,000');
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await expectWholeAmounts(page);
  await expectOnScale(page);

  await addCharge(page, /^Room/);
  await expect(amountOf(page, 'Example Clinic')).toHaveText('₹18,500');

  await expect(splitOf(page)).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(splitOf(page)).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.goto(`${stay}/interim`);
  await expect(page.getByRole('article')).toContainText('Total so far₹46,500');
  await expect(main(page)).not.toContainText('Payout');
});

test('of two desks at once the second is told that only the owner changes a split', async ({
  page,
  openAs,
  unique,
}) => {
  test.slow();
  await admit(page, unique('Rekha'));
  await addOperation(page);
  const other = await openAs('front_desk');
  await other.goto(page.url());

  const dialog = await openDialog(page);
  const late = await openDialog(other);
  await fillRows(dialog, THREE_ROWS);
  await fillRows(late, [{ head: 'Anaesthetist', amount: '9000' }]);
  await save(dialog);
  await expect(dialog).toBeHidden();
  await save(late);
  await expect(late.getByRole('alert')).toHaveText(
    'Only the owner can change a saved payout split.'
  );

  await other.reload();
  await expect(amountOf(other, 'Anaesthetist')).toHaveText('₹5,000');
  await expect(splitOf(other)).toContainText('Only the owner can change it.');
  await expect(splitOf(other).getByRole('button')).toHaveCount(0);
});

test('the owner changes and removes a split, and no paper ever shows it', async ({
  page,
  openAs,
  unique,
}) => {
  test.slow();
  const name = unique('Meena');
  await admit(page, name);
  const stay = page.url();
  await addOperation(page);
  const dialog = await openDialog(page);
  await fillRows(dialog, THREE_ROWS);
  await save(dialog);
  await expect(dialog).toBeHidden();

  const owner = await openAs('owner');
  await owner.goto(stay);
  await splitOf(owner).getByRole('button', { name: 'Change' }).click();
  const change = owner.getByRole('dialog', { name: 'Change payout split' });
  await expect(rowOf(change, 1).getByLabel('Amount')).toHaveValue('20000');
  await expect(
    rowOf(change, 1).getByLabel('Doctor').locator('option:checked')
  ).toHaveText('Dr Test One');
  await rowOf(change, 2).getByLabel('Amount').fill('6000');
  await save(change);
  await expect(change).toBeHidden();
  await expect(amountOf(owner, 'Anaesthetist')).toHaveText('₹6,000');
  await expect(amountOf(owner, 'Example Clinic')).toHaveText('₹16,000');

  await splitOf(owner).getByRole('button', { name: 'Remove' }).click();
  const remove = owner.getByRole('dialog', { name: 'Remove this payout split?' });
  await remove.getByRole('button', { name: 'Remove split' }).click();
  await expect(remove).toBeHidden();
  await expect(
    splitOf(owner).getByRole('button', { name: 'Add payout split' })
  ).toBeVisible();

  await page.reload();
  await openDialog(page);
  await fillRows(dialog, THREE_ROWS);
  await save(dialog);
  await expect(dialog).toBeHidden();

  // The discount is the clinic's.
  await page.getByRole('link', { name: 'Discharge', exact: true }).click();
  await page.getByRole('button', { name: 'Add discount' }).click();
  await page.getByLabel('Discount (₹)').fill('5000');
  await page.getByLabel('Reason for discount').fill('Long stay');
  await page.getByRole('button', { name: 'Discharge and make final bill' }).click();
  await expect(page.getByRole('heading', { name: /^Bill IPD\// })).toBeVisible();
  const bill = page.url();
  await expect(amountOf(page, 'Total')).toHaveText('₹40,000');
  await expect(amountOf(page, 'Example Clinic')).toHaveText('₹12,000');
  const surgeon = main(page).getByText(SURGEON);
  await expect(surgeon).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await page.emulateMedia({ media: 'print' });
  await expect(surgeon).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  const link = main(page).getByRole('link', { name, exact: true });
  const patient = (await link.getAttribute('href'))!;
  await page.getByRole('button', { name: 'Copy link' }).click();
  const shared = await page.getByLabel('Link to this receipt').inputValue();
  const stranger = await openAs(null);
  await stranger.goto(shared);
  await expect(stranger.getByRole('article')).toContainText('₹40,000');
  await expect(stranger.locator('body')).not.toContainText('Payout');
  await page.goto(`${bill}/print`);
  await expect(page.getByRole('article')).toContainText('₹40,000');
  await expect(main(page)).not.toContainText('Payout');

  await page.goto(patient);
  const admissions = (on: Page) => on.getByRole('table', { name: 'Admissions' });
  await expect(admissions(page)).toContainText('Payout split');
  await expect(amountOf(page, 'Example Clinic')).toHaveText('₹12,000');
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await expectWholeAmounts(page);
  await page.emulateMedia({ media: 'print' });
  await expect(admissions(page)).toBeVisible();
  await expect(surgeon).toBeHidden();

  const pharmacy = await openAs('pharmacy');
  await pharmacy.goto(patient);
  await expect(admissions(pharmacy)).toBeVisible();
  await expect(main(pharmacy)).not.toContainText('Payout');
});

test('a split that has become more than the bill is marked and holds up nothing', async ({
  page,
  unique,
}) => {
  test.slow();
  const name = unique('Nalini');
  await admit(page, name);
  await addOperation(page);
  await addCharge(page, /^Room/);
  const dialog = await openDialog(page);
  await fillRows(dialog, [{ head: 'Surgeon', doctor: 'Dr Test One', amount: '40000' }]);
  await save(dialog);
  await expect(dialog).toBeHidden();
  await expect(amountOf(page, 'Example Clinic')).toHaveText('₹6,500');

  const operation = page.getByRole('row', { name: /^Operation/ });
  await operation.getByRole('button', { name: 'Remove' }).click();
  const remove = page.getByRole('dialog', { name: 'Remove this charge?' });
  await remove.getByLabel('Reason').fill('Put off');
  await remove.getByRole('button', { name: 'Remove charge' }).click();
  await expect(remove).toBeHidden();
  await expect(splitOf(page)).toContainText(
    'The rows are ₹38,500 more than the total so far. The owner must correct the split.'
  );
  await expect(splitOf(page)).not.toContainText('Example Clinic');
  await expectAccessible(page);

  await page.getByRole('link', { name: 'Discharge', exact: true }).click();
  await expect(page.getByRole('heading', { name: `Discharge ${name}` })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Discharge and make final bill' })
  ).toBeEnabled();
});
