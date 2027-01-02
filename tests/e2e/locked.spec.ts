import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import {
  test as base,
  expect,
  expectNoSidewaysScroll,
  main,
  openMenu,
  USERS,
} from './fixtures';
import { LOCKED_BILLS_FILE, type Project, type SeededBills } from './seed-data';

/*
 * A clinic where only the owner makes bills and takes payments, on a server of its own:
 * what each desk still does there, and that the owner does everything.
 */

type Desk = 'front_desk' | 'pharmacy' | 'lab';
const REFUSED = 'Only the owner makes bills and takes payments here.';
const DAY = istDate(new Date(Date.now() + 3 * 86_400_000));

const test = base.extend<{
  /** Gives the window of the owner to a desk, with everything typed in it: like a page
   * that was open before the lock was turned on. */
  handOver: (owner: Page, desk: Desk) => Promise<void>;
}>({
  // The two projects share a database, and each has its half of the seed.
  seeded: async ({}, provide, { project }) => {
    const bills: Record<Project, SeededBills> = JSON.parse(
      readFileSync(LOCKED_BILLS_FILE, 'utf8')
    );
    await provide(project.name === 'locked' ? bills.chromium : bills.webkit);
  },
  handOver: async ({ sessionOf }, provide) => {
    await provide(async (owner, desk) => {
      const { cookies } = await sessionOf(desk);
      await owner.context().clearCookies();
      await owner.context().addCookies(cookies);
    });
  },
});

async function registerPatient(page: Page, name: string) {
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  await dialog.getByLabel('Name', { exact: true }).fill(name);
  await dialog.getByText('Female', { exact: true }).click();
  await dialog.getByLabel('Age in years').fill('34');
  await dialog.getByRole('button', { name: 'Register patient' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText(name);
}

/** Up to the main button. */
async function fillVisit(page: Page, name: string) {
  await page.goto('/opd/new');
  await registerPatient(page, name);
  const dropdown = page.getByRole('combobox', { name: 'Doctor' });
  if (await dropdown.isVisible()) {
    const option = dropdown.locator('option', { hasText: 'Dr Test Two' });
    await dropdown.selectOption(await option.getAttribute('value'));
  } else {
    await page.getByRole('radio', { name: 'Dr Test Two' }).check();
  }
  await page.getByLabel('Date').selectOption(DAY);
}

async function fillSale(page: Page, name: string) {
  await page.goto('/pharmacy/sale/new');
  await registerPatient(page, name);
  await page.getByRole('combobox', { name: 'Medicine' }).fill('Paracetamol');
  await page.getByRole('option', { name: 'Paracetamol 500' }).click();
  await page.getByLabel('Quantity of Paracetamol 500').fill('10');
}

async function fillLabBill(page: Page, name: string) {
  await page.goto('/lab/bill/new');
  await registerPatient(page, name);
  await page.getByRole('checkbox', { name: 'Urine routine' }).check();
}

async function fillServicesBill(page: Page, name: string) {
  await page.goto('/opd/bill/new');
  await registerPatient(page, name);
  await page.getByRole('checkbox', { name: 'Dressing' }).check();
}

const billHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: /^Bill / });
/** The number of the bill on screen. */
const billNoOf = async (page: Page) => (await billHeading(page).innerText()).slice(5);

/** The amount next to a label in the money box, such as "Balance due". */
const amountOf = (page: Page, label: string) =>
  page.locator(`main p:has(> span:text-is("${label}"))`).locator('span').last();

/** A bill with money still to come, as a desk sees it that may not take the money. */
async function expectReadOnly(page: Page, bill: string) {
  await page.goto(`${bill}?pay=1`);
  await expect(main(page).getByText(REFUSED)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Collect/ })).toHaveCount(0);
  // What is left to do with it comes first.
  await expect(main(page).locator('[data-button]').first()).toHaveText('Print');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByLabel('Link to this receipt')).toHaveValue(/\/r\/[\w-]{43}$/);
  await main(page).getByRole('link', { name: 'Print', exact: true }).click();
  await expect(page.getByRole('article')).toBeVisible();
}

async function expectNotAllowed(page: Page, address: string) {
  await page.goto(address);
  await expect(
    page.getByRole('heading', { name: 'Not allowed', level: 1 })
  ).toBeVisible();
}

/** Collects a bill that the owner has open, after the page went to a desk. */
async function expectPaymentRefused(owner: Page, handOver: () => Promise<void>) {
  await main(owner)
    .getByRole('button', { name: /^Collect ₹/ })
    .click();
  const dialog = owner.getByRole('dialog', { name: /^Collect from / });
  const send = dialog.getByRole('button', { name: /^Collect ₹/ });
  await expect(send).toBeVisible();
  await handOver();
  await send.click();
  await expect(dialog.getByText(REFUSED)).toBeVisible();
}

test.describe('the front desk', () => {
  test.use({ role: 'front_desk' });

  test('books a visit without its fee', async ({ page, unique }) => {
    await fillVisit(page, unique('Asha'));
    await expect(page.getByText('The owner takes the fee.')).toBeVisible();
    await expect(page.getByLabel('Amount received')).toHaveCount(0);
    for (const name of ['Book only', 'Collect the fee now', 'Add item or discount']) {
      await expect(page.getByRole('button', { name })).toHaveCount(0);
    }
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Book visit' }).click();
    await expect(page.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
    await expect(main(page).getByText('Fee not collected').first()).toBeVisible();
  });

  test('sees at a booked visit who takes the fee', async ({ page, unique }) => {
    const name = unique('Bela');
    await fillVisit(page, name);
    await page.getByRole('button', { name: 'Book visit' }).click();
    await expect(page.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Collect/ })).toHaveCount(0);

    const visit = new URL(page.url()).searchParams.get('booked');
    await page.goto(`/opd?visit=${visit}`);
    const pane = page.getByRole('region', { name: `Visit of ${name}` });
    await expect(
      pane.getByText('Fee not collected. The owner takes the fee.')
    ).toBeVisible();
    await expect(pane.getByLabel('Amount received')).toHaveCount(0);
    await expect(pane.getByRole('button', { name: 'Cancel visit' })).toBeVisible();
    // Neither here nor in the rows of the day.
    await expect(page.getByRole('button', { name: /^Collect/ })).toHaveCount(0);
  });

  test('is refused the fee of a form that was open before', async ({
    openAs,
    handOver,
    unique,
  }) => {
    const owner = await openAs('owner');
    await fillVisit(owner, unique('Chitra'));
    await owner.getByRole('button', { name: 'Collect the fee now' }).click();
    await expect(owner.getByLabel('Amount received')).toHaveValue('500');
    await handOver(owner, 'front_desk');
    await owner.getByRole('button', { name: 'Book and collect fee' }).click();
    await expect(owner.getByText(REFUSED)).toBeVisible();

    // The form catches up, and nothing of the first try was saved: the place is free.
    await expect(owner.getByLabel('Amount received')).toHaveCount(0);
    await owner.getByRole('button', { name: 'Book visit' }).click();
    await expect(owner.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
  });

  test('adds nothing to the bill of a visit', async ({
    page,
    openAs,
    handOver,
    unique,
  }) => {
    const name = unique('Esha');
    const owner = await openAs('owner');
    await fillVisit(owner, name);
    await owner.getByRole('button', { name: 'Collect the fee now' }).click();
    await owner.getByRole('button', { name: 'Book and collect fee' }).click();
    await expect(owner.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
    const visit = `/opd?visit=${new URL(owner.url()).searchParams.get('booked')}`;
    const paneOn = (screen: Page) =>
      screen.getByRole('region', { name: `Visit of ${name}` });

    await owner.goto(visit);
    await paneOn(owner).getByRole('button', { name: 'Add item' }).click();
    const dialog = owner.getByRole('dialog', { name: `Add item for ${name}` });
    await dialog.getByRole('button', { name: 'Add other item' }).click();
    const item = dialog.getByRole('group', { name: 'Other item 1' });
    await item.getByRole('textbox', { name: 'Other item' }).fill('Dressing');
    await item.getByLabel('Amount').fill('250');
    await handOver(owner, 'front_desk');
    await dialog.getByRole('button', { name: 'Collect ₹250' }).click();
    await expect(dialog.getByText(REFUSED)).toBeVisible();

    await page.goto(visit);
    await expect(paneOn(page).getByRole('link', { name: /^OPD\// })).toBeVisible();
    await expect(amountOf(page, 'Total')).toHaveText('₹500');
    await expect(paneOn(page).getByRole('button', { name: 'Add item' })).toHaveCount(0);
  });

  test('makes no bill without a visit', async ({ page, openAs, handOver, unique }) => {
    await page.goto('/opd');
    await expect(page.getByLabel('Date')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Bill without a visit' })).toHaveCount(0);
    await expectNotAllowed(page, '/opd/bill/new');

    const owner = await openAs('owner');
    await fillServicesBill(owner, unique('Devi'));
    await handOver(owner, 'front_desk');
    await owner.getByRole('button', { name: 'Make bill for ₹500' }).click();
    await expect(owner.getByText(REFUSED)).toBeVisible();
    await expect(billHeading(owner)).toHaveCount(0);
  });

  test('opens, prints and shares a bill, and takes no payment on it', async ({
    page,
    openAs,
    handOver,
    seeded,
  }) => {
    const bill = `/bills/${seeded.partPaid}`;
    await expectReadOnly(page, bill);
    await page.goto(`/dues?bill=${seeded.partPaid}`);
    await expect(main(page).getByText(REFUSED)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Collect/ })).toHaveCount(0);
    await page.goto('/dues');
    await expect(page.getByRole('table', { name: 'Bills with a balance' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Collect/ })).toHaveCount(0);

    const owner = await openAs('owner');
    await owner.goto(bill);
    await expectPaymentRefused(owner, () => handOver(owner, 'front_desk'));
    await page.goto(bill);
    await expect(amountOf(page, 'Balance due')).toHaveText('₹600');
  });

  test('sees an old balance, with the bills to look at only', async ({
    page,
    seeded,
  }) => {
    await page.goto(`/bills/${seeded.partPaid}`);
    const billNo = await billNoOf(page);
    const patient = main(page).locator('a[href^="/patients/"]');
    const patientId = (await patient.getAttribute('href'))!.split('/').pop();
    await page.goto(`/ipd/new?patient=${patientId}`);
    await expect(page.getByText(/^Old balance: ₹/)).toBeVisible();
    await expect(page.getByRole('link', { name: /^Collect ₹/ })).toHaveCount(0);
    await page.getByRole('link', { name: `₹600 for ${billNo}` }).click();
    await expect(billHeading(page)).toContainText(billNo);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('does the IPD as before, and the log has every step', async ({
    page,
    openAs,
    unique,
  }) => {
    test.slow();
    const name = unique('Farida');
    await page.goto('/ipd/new');
    await registerPatient(page, name);
    await page.getByLabel('Doctor').selectOption({ label: 'Dr Test Two, Paediatrics' });
    await page.getByRole('button', { name: 'Admit patient' }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    const services = page.getByLabel('Service');
    const room = services.locator('option').filter({ hasText: /^Room/ });
    await services.selectOption((await room.getAttribute('value'))!);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText(/^Added: /)).toBeVisible();

    await page.getByRole('button', { name: 'Take deposit' }).click();
    const deposit = page.getByRole('dialog', { name: 'Take deposit' });
    await deposit.getByLabel('Amount received').fill('617');
    await deposit.getByRole('button', { name: 'Take deposit' }).click();
    await expect(deposit).toBeHidden();
    await expect(amountOf(page, 'To pay so far')).toHaveText('₹883');

    await page.getByRole('link', { name: 'Discharge', exact: true }).click();
    await page.getByLabel('Amount received').fill('500');
    await page.getByRole('button', { name: 'Discharge and make final bill' }).click();
    await expect(billHeading(page)).toBeVisible();
    const billNo = await billNoOf(page);
    await page.getByRole('button', { name: 'Collect ₹383' }).click();
    const rest = page.getByRole('dialog', { name: `Collect from ${name}` });
    await rest.getByRole('button', { name: 'Collect ₹383' }).click();
    await expect(rest).toBeHidden();
    await expect(amountOf(page, 'Balance due')).toHaveText('₹0');

    const owner = await openAs('owner');
    await owner.goto('/reports/audit');
    for (const said of [
      `Made bill ${billNo} of ₹1,500, ₹1,117 paid`,
      'Took a deposit of ₹617 (Cash), receipt RCP/',
      'Took ₹383 (Cash), receipt RCP/',
      'Added the charge Room, one day to admission ADM/',
      'Discharged the patient of admission ADM/',
    ]) {
      const entry = owner.getByRole('row').filter({ hasText: said }).first();
      await expect(entry).toContainText(USERS.front_desk.name);
    }
  });
});

test.describe('the pharmacy', () => {
  test.use({ role: 'pharmacy' });

  test('adds stock and makes no sale', async ({ page, openAs, handOver, unique }) => {
    for (const address of ['/', '/pharmacy', '/pharmacy/bills']) {
      await page.goto(address);
      await expect(main(page).getByRole('link', { name: 'Add stock' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'New sale' })).toHaveCount(0);
    }
    await page.goto('/patients');
    await expect(page.getByRole('heading', { name: 'Patients', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'New sale' })).toHaveCount(0);
    await expectNotAllowed(page, '/pharmacy/sale/new');

    const owner = await openAs('owner');
    await fillSale(owner, unique('Gauri'));
    await handOver(owner, 'pharmacy');
    await owner.getByRole('button', { name: 'Make bill for ₹100' }).click();
    await expect(owner.getByText(REFUSED)).toBeVisible();
    await expect(billHeading(owner)).toHaveCount(0);
  });

  test('sees the sale of the owner and takes no payment on it', async ({
    page,
    openAs,
    handOver,
    unique,
  }) => {
    const owner = await openAs('owner');
    await fillSale(owner, unique('Hema'));
    await owner.getByLabel('Amount received').fill('40');
    await owner.getByRole('button', { name: 'Make bill for ₹100' }).click();
    await expect(billHeading(owner)).toBeVisible();
    const billNo = await billNoOf(owner);

    await page.goto('/pharmacy/bills');
    await main(page).getByRole('link', { name: billNo }).click();
    await expect(billHeading(page)).toContainText(billNo);
    await expectReadOnly(page, new URL(page.url()).pathname);
    await expectPaymentRefused(owner, () => handOver(owner, 'pharmacy'));

    const again = await openAs('owner');
    await again.goto('/reports/audit');
    const entry = again
      .getByRole('row')
      .filter({ hasText: `Made bill ${billNo} of ₹100, ₹40 paid` });
    await expect(entry).toContainText(USERS.owner.name);
  });
});

test.describe('the lab', () => {
  test.use({ role: 'lab' });

  test('makes no bill', async ({ page, openAs, handOver, unique }) => {
    for (const address of ['/lab', '/lab/bills']) {
      await page.goto(address);
      await expect(page.getByRole('link', { name: 'Lab bills' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'New lab bill' })).toHaveCount(0);
    }
    await expect(await openMenu(page)).toContainText('My collection');
    await expectNotAllowed(page, '/lab/bill/new');

    const owner = await openAs('owner');
    await fillLabBill(owner, unique('Indu'));
    await handOver(owner, 'lab');
    await owner.getByRole('button', { name: 'Make bill for ₹120' }).click();
    await expect(owner.getByText(REFUSED)).toBeVisible();
    await expect(billHeading(owner)).toHaveCount(0);
  });

  test('works on the bill of the owner and takes no payment on it', async ({
    page,
    openAs,
    handOver,
    unique,
  }) => {
    const name = unique('Jaya');
    const owner = await openAs('owner');
    await fillLabBill(owner, name);
    await owner.getByLabel('Amount received').fill('20');
    await owner.getByRole('button', { name: 'Make bill for ₹120' }).click();
    await expect(billHeading(owner)).toBeVisible();

    await page.goto('/lab');
    const row = page.getByRole('row').filter({ hasText: name });
    await row.getByRole('button', { name: 'Mark sample taken' }).click();
    await expect(row).toContainText('Waiting for report');
    await row.getByRole('link', { name }).click();
    await expect(billHeading(page)).toBeVisible();
    await expectReadOnly(page, new URL(page.url()).pathname);
    await expectPaymentRefused(owner, () => handOver(owner, 'lab'));
  });
});

test.describe('the owner', () => {
  test.use({ role: 'owner' });

  test('books with the fee, bills without a visit, and takes the rest', async ({
    page,
    unique,
  }) => {
    await fillVisit(page, unique('Kiran'));
    await page.getByRole('button', { name: 'Collect the fee now' }).click();
    await page.getByRole('button', { name: 'Book and collect fee' }).click();
    await expect(page.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
    await expect(page.getByText('Paid', { exact: true })).toBeVisible();

    await page.goto('/opd');
    await page.getByRole('link', { name: 'Bill without a visit' }).click();
    await expect(page).toHaveURL('/opd/bill/new');
    await fillServicesBill(page, unique('Lalita'));
    await page.getByLabel('Amount received').fill('100');
    await page.getByRole('button', { name: 'Make bill for ₹500' }).click();
    await expect(billHeading(page)).toBeVisible();
    await expect(page.getByText(REFUSED)).toHaveCount(0);
    await page.getByRole('button', { name: 'Collect ₹400' }).click();
    const dialog = page.getByRole('dialog', { name: /^Collect from / });
    await dialog.getByRole('button', { name: 'Collect ₹400' }).click();
    await expect(dialog).toBeHidden();
    await expect(amountOf(page, 'Balance due')).toHaveText('₹0');
  });
});
