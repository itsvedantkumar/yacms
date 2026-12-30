import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { formatINR } from '../../src/domain/money';
import { expect, expectNoSidewaysScroll, test, USERS } from './fixtures';
import { openPath } from './screens';

/** The row of a `DataTable` that starts with this name. */
const rowOf = (page: Page, table: string, name: string) =>
  page
    .getByRole('table', { name: table })
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name, exact: true }) });

/** Clicks "Download CSV" and reads the file. */
async function downloadCsv(page: Page) {
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download CSV' }).click();
  const file = await download;
  return {
    name: file.suggestedFilename(),
    text: await readFile(await file.path(), 'utf8'),
  };
}

/** Opens the statement of the patient of a seeded bill. */
async function openStatement(page: Page, billId: number, days = '') {
  await page.goto(`/bills/${billId}`);
  const link = page.locator('main a[href^="/patients/"]');
  const patientId = (await link.getAttribute('href'))!.split('/').pop();
  await page.goto(`/statement/${patientId}${days}`);
  await expect(
    page.getByRole('article').getByRole('heading', { name: 'Patient statement' })
  ).toBeVisible();
}

test.describe('the owner', () => {
  test.use({ role: 'owner' });

  test('sees the money of every staff member for a day', async ({ page }) => {
    await page.goto('/reports');
    const reports = page.getByRole('navigation', { name: 'Reports' }).getByRole('link');
    await expect(reports).toHaveText([
      /^Day-end collection/,
      /^Doctors' share/,
      /^Audit log/,
    ]);
    for (const report of ['Audit log', "Doctors' share", 'Day-end collection']) {
      await page.goto('/reports');
      await reports.filter({ hasText: report }).click();
      await expect(page.getByRole('heading', { name: report, level: 1 })).toBeVisible();
      const back = page.getByRole('link', { name: 'Back to Reports' });
      await expect(back).toHaveAttribute('href', '/reports');
    }
    const staff = 'Money taken by each staff member';
    await expect(rowOf(page, staff, USERS.front_desk.name)).toContainText('₹');
    await expect(rowOf(page, staff, USERS.pharmacy.name)).toContainText('₹');
    await expectNoSidewaysScroll(page);

    const { name, text } = await downloadCsv(page);
    expect(name).toMatch(/^day-end-\d{4}-\d\d-\d\d\.csv$/);
    expect(text).toContain('Date,Staff,Cash,UPI,Card,Bank,Total\r\n');
    expect(text).toContain(`,${USERS.front_desk.name},`);

    await page.getByRole('link', { name: 'Yesterday' }).click();
    await expect(page.getByText('No money taken on this day')).toBeVisible();
    await page.getByLabel('Date').fill('2026-01-15');
    await expect(page.getByText('15 Jan 2026')).toBeVisible();
  });

  test('counts the cash and corrects a wrong payment mode', async ({ page, openAs }) => {
    // The deposit of the admitted patient is only read elsewhere, so take a new one.
    const desk = await openAs('front_desk');
    const project = test.info().project.name;
    await desk.goto('/ipd');
    await desk.getByRole('link', { name: `Ward Sample ${project}` }).click();
    await desk.getByRole('button', { name: 'Take deposit' }).click();
    const deposit = desk.getByRole('dialog', { name: 'Take deposit' });
    await deposit.getByLabel('Amount received').fill('731');
    await deposit.getByRole('button', { name: 'Take deposit' }).click();
    await expect(deposit).toBeHidden();

    await page.goto('/reports/day-end');
    const row = page
      .getByRole('table', { name: 'All payments and refunds of this day' })
      .getByRole('row')
      .filter({ hasText: `Ward Sample ${project}` })
      .filter({ hasText: '₹731' })
      .last();
    await expect(page.getByText(/^All payments and refunds \(\d+\)$/)).toBeVisible();
    await expect(row).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('cell', { name: '₹731' }).first()).toBeVisible();
    await page.emulateMedia({ media: null });

    const counted = page.getByLabel('Cash counted');
    await counted.fill('1');
    await expect(page.getByText(/^₹[\d,.]+ short$/)).toBeVisible();
    await counted.fill('99,99,999');
    await expect(page.getByText(/^₹[\d,.]+ over$/)).toBeVisible();
    await page.getByRole('link', { name: 'list of payments' }).click();
    await expect(row).toContainText('Cash');
    await expect(row).toContainText(USERS.front_desk.name);
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: /^Change mode/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Change mode' });
    await dialog.getByText('UPI', { exact: true }).click();
    await dialog.getByLabel('Reason').fill('Pressed the wrong one');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(row).toContainText('Changed from Cash');
    await expectNoSidewaysScroll(page);

    await page.goto('/reports/audit');
    const said = page
      .getByRole('row')
      .filter({ hasText: /Corrected ₹731 on receipt RCP\S+ from Cash to UPI/ });
    await expect(said.first()).toContainText('Reason: Pressed the wrong one');
  });

  test('prints the day end without what is only for the screen', async ({ page }) => {
    await page.addInitScript(() => {
      window.print = () => document.body.setAttribute('data-printed', '');
    });
    await page.goto('/reports/day-end');
    await page.getByRole('button', { name: 'Print' }).click();
    await expect(page.locator('body[data-printed]')).toBeVisible();

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('heading', { name: 'Day-end collection' })).toBeVisible();
    await expect(page.getByText('Total collected')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'By staff member' })).toBeVisible();
    await expect(page.getByRole('table', { name: /^All payments/ })).toBeVisible();
    // No cards, whose colours would only cost ink.
    const cards = page.getByRole('main').locator('.card');
    for (const card of await cards.all()) {
      await expect(card).toHaveCSS('box-shadow', 'none');
      await expect(card).toHaveCSS('background-image', 'none');
      await expect(card).toHaveCSS('border-top-width', '0px');
    }
    await expect(page.getByLabel('Date', { exact: true })).toBeHidden();
    await expect(page.getByRole('link', { name: 'Download CSV' })).toBeHidden();
    await expect(page.getByRole('button')).toHaveCount(0);
  });

  test('sees what each doctor billed and the shares', async ({ page }) => {
    await page.goto('/reports/doctors');
    const row = rowOf(page, 'Amount billed and shares by doctor', 'Dr Test Two');
    await expect(row).toBeVisible();
    const cells = await row.getByRole('cell').allTextContents();
    const [billed, doctor, clinic] = cells
      .slice(2)
      .map((cell) => Number(cell.replace(/[₹,]/g, '')));
    expect(billed).toBeGreaterThan(0);
    // Rounded per bill line, so many discounted lines can be some paise off 70%.
    expect(Math.abs(doctor! - billed! * 0.7)).toBeLessThan(1);
    expect(doctor! + clinic!).toBeCloseTo(billed!);
    await expectNoSidewaysScroll(page);
    await expect(
      page.getByText(/^This counts all billed work, paid or not/)
    ).toBeVisible();
    const { name, text } = await downloadCsv(page);
    expect(name).toMatch(/^doctors-share-\d{4}-\d\d-\d\d-to-\d{4}-\d\d-\d\d\.csv$/);
    expect(text).toContain(',Dr Test Two,');

    await page.getByRole('link', { name: 'Last month' }).click();
    await expect(page.getByText('Nothing billed for a doctor')).toBeVisible();
  });

  test('reads in the audit log what was changed about a patient and a medicine', async ({
    page,
    openAs,
    unique,
  }) => {
    const desk = await openAs('front_desk');
    await desk.goto('/patients/new');
    await expect(desk.getByLabel('Name', { exact: true })).toBeFocused();
    await desk.getByLabel('Name', { exact: true }).fill(unique('Renamed'));
    await desk.getByText('Female', { exact: true }).click();
    await desk.getByLabel('Age in years').fill('34');
    await desk.getByRole('button', { name: 'Register patient' }).click();
    const patientId = (await desk.getByText(/^[A-Z]+-\d{6}, /).innerText()).split(
      ','
    )[0]!;
    await desk.getByRole('link', { name: 'Edit details' }).click();
    const other = unique('Other');
    await desk.getByLabel('Name', { exact: true }).fill(other);
    await desk.getByLabel('Age in years').fill('51');
    await desk.getByRole('button', { name: 'Save changes' }).click();
    await expect(desk.getByRole('heading', { level: 1, name: other })).toBeVisible();

    const medicine = unique('Unmarked');
    await page.goto('/pharmacy/medicines');
    await page.getByRole('button', { name: 'Add medicine' }).click();
    const add = page.getByRole('dialog', { name: 'Add medicine' });
    await add.getByLabel('Name and strength').fill(medicine);
    await add.getByLabel('Schedule H1 medicine').check();
    await add.getByLabel('Batch number').fill('UM-1');
    await add.getByLabel('Mfg. date').fill('01/2026');
    await add.getByLabel('Expiry').fill('01/2099');
    await add.getByLabel('Packs received').fill('2');
    await add.getByLabel('Pack size').fill('10');
    await add.getByLabel('Pack MRP').fill('1');
    await add.getByRole('button', { name: 'Add medicine' }).click();
    await page.getByRole('button', { name: 'Edit medicine' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit medicine' });
    await edit.getByLabel('Schedule H1 medicine').uncheck();
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(edit).toBeHidden();

    // Other tests write in the log too, so the entry may be on a later page.
    const open = async (sentence: string) => {
      const entry = page.getByRole('link', { name: sentence, exact: true });
      // WebKit reports "Load failed" for a page that is left while its parts still load.
      await page.waitForLoadState('networkidle');
      await page.goto('/reports/audit');
      await expect(async () => {
        if (await entry.isVisible()) return;
        await page.getByRole('link', { name: 'Older' }).click({ timeout: 1000 });
        await expect(entry).toBeVisible({ timeout: 2000 });
      }).toPass();
      await expectNoSidewaysScroll(page);
      await entry.click();
    };
    await open(`Changed the name and age of patient ${patientId}`);
    await expect(page.getByRole('heading', { level: 1, name: other })).toBeVisible();
    for (const sentence of [
      `Changed the medicine ${medicine}: no longer Schedule H1`,
      `Added 20 tablets of ${medicine} to the stock, batch UM-1, MRP ₹1 for 10 tablets`,
      `Added the medicine ${medicine}, Schedule H1, GST 5%`,
    ]) {
      await open(sentence);
      await expect(page.getByRole('heading', { level: 1, name: medicine })).toBeVisible();
    }
  });

  test('reads in the audit log who did what', async ({ page, openAs, seeded }) => {
    const desk = await openAs('front_desk');
    await openPath(desk, `/bills/${seeded.refundDue}`);
    const title = await desk.getByRole('heading', { level: 1 }).textContent();
    await desk.getByRole('button', { name: 'Copy link' }).click();
    await expect(desk.getByLabel('Link to this receipt')).toBeVisible();

    await page.goto('/reports/audit');
    const said = `Made a link to share ${title!.replace('Bill', 'bill')}`;
    const row = page
      .getByRole('row')
      .filter({ has: page.getByRole('link', { name: said }) })
      .first();
    await expect(row).toContainText(USERS.front_desk.name);
    await expectNoSidewaysScroll(page);
  });
});

test.describe('the front desk', () => {
  test.use({ role: 'front_desk' });

  test('sees only its own collection and no other report', async ({ page }) => {
    await page.goto('/reports/day-end');
    await expect(page.getByRole('heading', { name: 'My collection' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to Reports' })).toHaveCount(0);
    await expect(page.getByText('Total collected')).toBeVisible();
    await expect(page.getByText(USERS.pharmacy.name)).toBeHidden();
    const { text } = await downloadCsv(page);
    expect(text).not.toContain(USERS.pharmacy.name);

    for (const path of ['/reports', '/reports/doctors', '/reports/audit']) {
      await page.goto(path);
      await expect(page).toHaveURL('/not-allowed');
    }
    const refused = await page.request.get('/reports/doctors/csv');
    expect(refused.status()).toBe(403);
    expect((await page.request.get('/reports/dues/csv')).status()).toBe(200);
  });

  test('prints a statement with one total', async ({ page, seeded }) => {
    await openStatement(page, seeded.refundDue);
    const paper = page.getByRole('article');
    await expect(paper).toContainText('IPD₹3,000');
    await expect(paper).toContainText(`Paid${formatINR(-5000_00)}`);
    await expect(paper).toContainText('Refund due₹2,000');
    await expectNoSidewaysScroll(page);
    await page.emulateMedia({ media: 'print' });
    await expect(paper).toBeVisible();
    await expect(page.getByLabel('From')).toBeHidden();
  });

  test('sees a current admission apart from the bills', async ({ page, seeded }) => {
    await openStatement(page, seeded.onIpdAccount);
    const paper = page.getByRole('article');
    await expect(paper).toContainText('Now admitted');
    await expect(paper).toContainText('Pharmacy and lab on account₹550');
    await expect(paper).toContainText(`Deposits${formatINR(-2000_00)}`);
    // Nothing is finished yet, so there is no total of nothing.
    await expect(paper).not.toContainText('Total due');
    await expect(paper).toContainText('Deposit left₹1,450');
  });

  test('chooses the days of a statement', async ({ page, seeded }) => {
    await openStatement(page, seeded.refundDue, '?from=2026-01-01&to=2026-01-31');
    const paper = page.getByRole('article');
    await expect(paper).toContainText('1 Jan 2026 to 31 Jan 2026');
    await expect(paper).toContainText('No bills in this period.');
    await expect(paper).toContainText('With the bills of other days');
  });
});

test('other desks and strangers get no statement and no file', async ({ openAs }) => {
  const pharmacy = await openAs('pharmacy');
  await pharmacy.goto('/statement/1');
  await expect(pharmacy).toHaveURL('/not-allowed');
  expect((await pharmacy.request.get('/reports/dues/csv')).status()).toBe(403);

  const stranger = await openAs(null);
  for (const report of ['day-end', 'doctors', 'dues']) {
    await stranger.goto(`/reports/${report}/csv`);
    await expect(stranger).toHaveURL(/\/login/);
  }
});
