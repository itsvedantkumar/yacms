import type { Page } from '@playwright/test';
import { formatINR } from '../../src/domain/money';
import { expectWholeAmounts } from './checks';
import { EXPIRED_TOKEN, expect, expectNoSidewaysScroll, main, test } from './fixtures';

test.use({ role: 'front_desk' });

/** The amount next to a label in the money box, such as "Balance due". */
const amountOf = (page: Page, label: string) =>
  page.locator(`main p:has(> span:text-is("${label}"))`).locator('span').last();
/** The window that takes the money of a seeded bill. */
const collectWindow = (page: Page) =>
  page.getByRole('dialog', { name: /^Collect from Billing Sample/ });

test('a bill takes a part payment, then the rest', async ({ page, seeded }) => {
  await page.goto(`/bills/${seeded.unpaid}`);
  await expect(page.getByText('Unpaid', { exact: true })).toBeVisible();
  await expect(amountOf(page, 'Balance due')).toHaveText('₹1,000');

  await page.getByRole('button', { name: 'Collect ₹1,000' }).click();
  const dialog = collectWindow(page);
  await dialog.getByRole('button', { name: 'Part payment or change' }).click();
  const amount = dialog.getByLabel('Amount received');
  await expect(amount).toHaveValue('1000');
  await amount.fill('1001');
  await dialog.getByRole('button', { name: 'Collect ₹1,001' }).click();
  await expect(amount).toHaveAccessibleDescription(
    'Amount is more than the balance due (₹1,000).'
  );
  await expect(amount).toBeFocused();
  // Said once, at the box.
  const refused = dialog.getByText('Amount is more than the balance due');
  await expect(refused.filter({ visible: true })).toHaveCount(1);
  await amount.fill('400');
  const given = dialog.getByLabel('Cash given by patient');
  await given.fill('300');
  await expect(dialog.getByText('₹100 short')).toBeVisible();
  await given.fill('500');
  await expect(dialog.getByText('Give back ₹100')).toBeVisible();
  await expect(dialog.getByText('Balance after this: ₹600')).toBeVisible();
  await dialog.getByRole('button', { name: 'Collect ₹400' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Part paid', { exact: true })).toBeVisible();
  await expect(amountOf(page, 'Balance due')).toHaveText('₹600');

  await page.getByRole('button', { name: 'Collect ₹600' }).click();
  await dialog.getByRole('button', { name: 'Part payment or change' }).click();
  await expect(given).toBeVisible();
  await dialog.getByText('UPI', { exact: true }).click();
  await expect(given).toBeHidden();
  await dialog.getByLabel('Reference number').fill('UPI 7781');
  await dialog.getByRole('button', { name: 'Collect ₹600' }).click();
  await expect(amountOf(page, 'Balance due')).toHaveText('₹0');
  await expect(page.getByRole('button', { name: /^Collect/ })).toBeHidden();

  await main(page).getByRole('link', { name: 'Print' }).click();
  const paper = page.getByRole('article');
  await expect(paper).toContainText('Bill cum Receipt');
  await expect(paper).toContainText('One Thousand Rupees Only');
  await expect(paper).toContainText('Paid by Cash');
  await expect(paper).toContainText('ref. UPI 7781');
  await expectNoSidewaysScroll(page);
});

test('the first button is the next step of this bill', async ({
  page,
  openAs,
  seeded,
}) => {
  const first = (window: Page) => main(window).locator('[data-button]').first();
  await page.goto(`/bills/${seeded.partPaid}`);
  await expect(first(page)).toHaveText('Collect ₹600');
  await page.goto(`/bills/${seeded.paid}`);
  await expect(first(page)).toHaveText('Print');

  // Only the owner can give the money back.
  await page.goto(`/bills/${seeded.refundDue}`);
  await expect(page.getByText('Only the owner can give the money back.')).toBeVisible();
  await expect(first(page)).toHaveText('Print');
  const owner = await openAs('owner');
  await owner.goto(`/bills/${seeded.refundDue}`);
  await expect(amountOf(owner, 'Refund due')).toHaveText('₹2,000');
  await expect(first(owner)).toHaveText('Refund money');
  await first(owner).click();
  const dialog = owner.getByRole('dialog', { name: 'Refund money' });
  await expect(dialog.getByLabel('Amount given back')).toHaveValue('2000');
});

test('a bill looks the same on its page and beside the pending payments', async ({
  page,
  seeded,
}) => {
  /** From the name of the patient to the last of the buttons that every bill has. */
  const read = async () => {
    const copy = main(page).getByRole('button', { name: 'Copy link' });
    await expect(copy).toBeVisible();
    return main(page)
      .locator('[data-bill-pane]')
      .evaluate((pane) => {
        const lines = (pane as HTMLElement).innerText.split('\n').filter(Boolean);
        return lines.slice(0, lines.indexOf('Copy link') + 1);
      });
  };
  await page.goto(`/bills/${seeded.partPaid}`);
  const own = await read();
  expect(own).toEqual([
    'BS',
    expect.stringMatching(/^Billing Sample/),
    expect.stringMatching(/^[A-Z]+-\d{6}, 52 y, Male, 9811111111$/),
    expect.stringMatching(/^OPD\//),
    'Part paid',
    'Total',
    '₹1,000',
    'Paid',
    '₹400',
    'Balance due',
    '₹600',
    'Collect ₹600',
    'Print',
    'Send bill on WhatsApp',
    'Copy link',
  ]);

  await page.goto(`/dues?bill=${seeded.partPaid}`);
  const [initials, name, id, day, ...rest] = await read();
  expect(day).toMatch(/^Billed on /);
  expect([initials, name, id, ...rest]).toEqual(own);
  await main(page).getByRole('link', { name: own[3], exact: true }).click();
  await expect(page).toHaveURL(`/bills/${seeded.partPaid}`);
});

test('a pending payment is collected from its row', async ({ page, unique }) => {
  const name = unique('Pending');
  await page.goto('/opd/bill/new');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const person = page.getByRole('dialog', { name: 'Register new patient' });
  await person.getByLabel('Name').fill(name);
  await person.getByText('Female', { exact: true }).click();
  await person.getByLabel('Age in years').fill('34');
  await person.getByRole('button', { name: 'Register patient' }).click();
  await expect(person).toBeHidden();
  await page.getByRole('checkbox', { name: 'Dressing' }).check();
  await page.getByLabel('Amount received').fill('100');
  await page.getByRole('button', { name: 'Make bill for ₹500' }).click();
  await expect(page.getByRole('heading', { name: /^Bill OPD\// })).toBeVisible();

  await page.goto('/dues');
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('of ₹500');
  await expect(row.getByRole('link', { name })).toHaveAttribute(
    'href',
    /^\/dues\?bill=\d+$/
  );
  await row.getByRole('button', { name: `Collect ₹400 from ${name}` }).click();
  // The button of the row does not open its bill as well.
  await expect(page).toHaveURL('/dues');
  const dialog = page.getByRole('dialog', { name: `Collect from ${name}` });
  await dialog.getByRole('button', { name: 'Collect ₹400' }).click();
  await expect(page.locator('[data-toast]')).toContainText(
    `₹400 collected from ${name}, Cash.`
  );
  await expect(row).toHaveCount(0);
  // Its row is gone, and the keyboard goes on from the top of the page.
  await expect(main(page)).toBeFocused();
});

test('a link to pay opens the payment at once', async ({ page, seeded }) => {
  await page.goto(`/bills/${seeded.partPaid}?pay=1`);
  const dialog = collectWindow(page);
  await expect(dialog.getByRole('button', { name: 'Collect ₹600' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close this window' }).click();
  await expect(dialog).toBeHidden();
  // Nothing to pay, nothing to open.
  await page.goto(`/bills/${seeded.paid}?pay=1`);
  await expect(page.getByRole('link', { name: 'Print' })).toBeVisible();
  await expect(dialog).toBeHidden();
});

test('the owner changes the mode of a payment taken today', async ({
  page,
  openAs,
  seeded,
}) => {
  await page.goto(`/bills/${seeded.paid}`);
  const table = page.getByRole('table', { name: 'Payments and refunds on this bill' });
  await expect(table).toContainText('UPI');
  await expect(page.getByRole('button', { name: /^Change mode/ })).toBeHidden();

  const owner = await openAs('owner');
  await owner.goto(`/bills/${seeded.paid}`);
  await owner.getByRole('button', { name: /^Change mode of RCP/ }).click();
  const dialog = owner.getByRole('dialog', { name: 'Change mode' });
  await expect(dialog).toContainText('₹140 is saved as UPI');
  await expect(dialog.getByRole('radio', { name: 'UPI' })).toBeHidden();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('Choose how it is paid.')).toBeVisible();
  await expect(dialog.getByLabel('Reason')).toHaveAccessibleDescription(
    'Write the reason.'
  );
  await dialog.getByText('Card', { exact: true }).click();
  await dialog.getByLabel('Reason').fill('Paid by card');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(table).toContainText('Changed from UPI');
  await expect(amountOf(page, 'Paid')).toHaveText('₹140');
});

test('the bill of a new visit says until when a follow-up is free', async ({
  page,
  seeded,
}) => {
  await page.goto(`/bills/${seeded.partPaid}/print`);
  const paper = page.getByRole('article');
  await expect(paper).toContainText(/Follow-up visit until \d+ \w{3} \d{4}: free/);
  await page.goto(`/bills/${seeded.paid}/print`);
  await expect(paper).toContainText('Cash Memo');
  await expect(paper).not.toContainText('Follow-up');
});

test('payments and deposits have their own slip', async ({ page, seeded }) => {
  await page.goto(`/bills/${seeded.partPaid}`);
  await page.getByRole('link', { name: /^RCP\// }).click();
  const paper = page.getByRole('article');
  await expect(paper).toContainText('Four Hundred Rupees Only');
  await expect(paper.getByRole('heading')).toHaveText('Receipt');
  await page.goto(`/payments/${seeded.depositPayment}/print`);
  await expect(paper.getByRole('heading')).toHaveText('Deposit receipt');
  await expect(paper).toContainText(/Admission no\.ADM\/E2E\//);
});

test('only the paper is printed', async ({ page, seeded }) => {
  await page.goto(`/bills/${seeded.partPaid}/print`);
  await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('article')).toBeVisible();
  await expect(page.locator('[data-shell="header"]')).toBeHidden();
  await expect(page.locator('[data-shell="title"]').first()).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
  const demo = page.getByText('Demo. Do not enter').filter({ visible: true });
  await expect(demo).toHaveCount(0);
});

test('a copied link shows the receipt to anyone', async ({ page, openAs, seeded }) => {
  await page.goto(`/bills/${seeded.partPaid}`);
  await page.getByRole('button', { name: 'Copy link' }).click();
  const url = await page.getByLabel('Link to this receipt').inputValue();
  expect(url).toMatch(/^http:\/\/localhost:\d+\/r\/[\w-]{43}$/);

  const patient = await openAs(null);
  const response = await patient.goto(url);
  expect(response!.headers()['cache-control']).toMatch(/private.*no-store/);
  await expect(
    patient.getByRole('heading', { name: 'Receipt from Example Clinic', level: 1 })
  ).toBeVisible();
  const paper = patient.getByRole('article');
  await expect(paper).toContainText('One Thousand Rupees Only');
  await expect(paper).toContainText('Balance due₹600');
  await expectNoSidewaysScroll(patient);
});

test('links that went to the wrong person are turned off at once', async ({
  openAs,
  unique,
}) => {
  const desk = await openAs('front_desk');
  await desk.goto('/opd/bill/new');
  await desk.getByRole('button', { name: 'Register new patient' }).click();
  const person = desk.getByRole('dialog', { name: 'Register new patient' });
  await person.getByLabel('Name').fill(unique('Shared'));
  await person.getByText('Female', { exact: true }).click();
  await person.getByLabel('Age in years').fill('34');
  await person.getByRole('button', { name: 'Register patient' }).click();
  await expect(person).toBeHidden();
  await desk.getByRole('checkbox', { name: 'Dressing' }).check();
  await desk.getByRole('button', { name: /^Make bill/ }).click();
  await expect(desk.getByRole('heading', { name: /^Bill OPD\// })).toBeVisible();

  const off = desk.getByRole('button', { name: 'Turn off links' });
  const box = desk.getByLabel('Link to this receipt');
  await expect(off).toHaveCount(0);
  await desk.getByRole('button', { name: 'Copy link' }).click();
  const url = await box.inputValue();
  const stranger = await openAs(null);
  await stranger.goto(url);
  await expect(stranger.getByRole('article')).toBeVisible();

  // Also later, when the page was opened again.
  await desk.reload();
  await off.click();
  const dialog = desk.getByRole('dialog', { name: 'Turn off the links to this bill?' });
  await expectNoSidewaysScroll(desk);
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await stranger.reload();
  await expect(stranger.getByRole('article')).toBeVisible();

  await off.click();
  await dialog.getByRole('button', { name: 'Turn off links' }).click();
  await expect(desk.getByText('The links to this bill no longer work.')).toBeVisible();
  await expect(off).toHaveCount(0);
  await stranger.reload();
  await expect(stranger.getByRole('article')).toHaveCount(0);
  await expect(stranger.getByText('This link has expired.')).toBeVisible();

  await desk.getByRole('button', { name: 'Copy link' }).click();
  await expect(off).toBeVisible();
  await stranger.goto(await box.inputValue());
  await expect(stranger.getByRole('article')).toBeVisible();
});

test('a refund and a discount keep their minus on a small phone', async ({
  openAs,
  unique,
}) => {
  const owner = await openAs('owner');
  await owner.setViewportSize({ width: 360, height: 740 });
  await owner.goto('/opd/bill/new');
  await owner.getByRole('button', { name: 'Register new patient' }).click();
  const person = owner.getByRole('dialog', { name: 'Register new patient' });
  await person.getByLabel('Name').fill(unique('Refunded'));
  await person.getByText('Female', { exact: true }).click();
  await person.getByLabel('Age in years').fill('34');
  await person.getByRole('button', { name: 'Register patient' }).click();
  await expect(person).toBeHidden();
  await owner.getByRole('checkbox', { name: 'Dressing' }).check();
  await owner.getByRole('button', { name: 'Add discount' }).click();
  await owner.getByLabel('Discount (₹)').fill('40');
  await owner.getByLabel('Reason for discount').fill('Staff family');
  await owner.getByRole('button', { name: /^Make bill/ }).click();
  await expect(owner.getByRole('heading', { name: /^Bill OPD\// })).toBeVisible();
  const bill = owner.url();

  await owner.getByRole('button', { name: 'Refund money' }).click();
  const refund = owner.getByRole('dialog', { name: 'Refund money' });
  const back = refund.getByLabel('Amount given back');
  await back.fill('461');
  await refund.getByLabel('Reason').fill('Charged too much');
  await refund.getByRole('button', { name: 'Refund money' }).click();
  await expect(back).toHaveAttribute('aria-invalid', 'true');
  // Said once, at the box.
  const refused = refund.getByText('Refund is more than the amount paid');
  await expect(refused.filter({ visible: true })).toHaveCount(1);
  await back.fill('120');
  await refund.getByRole('button', { name: 'Refund money' }).click();
  await expect(refund).toBeHidden();
  await expect(amountOf(owner, 'Balance due')).toHaveText('₹120');
  await expectWholeAmounts(owner);
  await owner.getByRole('button', { name: 'Copy link' }).click();
  const link = await owner.getByLabel('Link to this receipt').inputValue();

  const patient = await openAs(null);
  await patient.setViewportSize({ width: 360, height: 740 });
  for (const [page, address] of [
    [owner, `${bill}/print`],
    [patient, link],
  ] as const) {
    await page.goto(address);
    const paper = page.getByRole('article');
    await expect(paper).toContainText(formatINR(-120_00));
    await expect(paper).toContainText(formatINR(-40_00));
    await expectWholeAmounts(page);
    await expectNoSidewaysScroll(page);
  }
});

test('WhatsApp opens with the link in the message', async ({ page, seeded }) => {
  await page
    .context()
    .route('https://wa.me/**', (route) => route.fulfill({ body: 'ok' }));
  await page.goto(`/bills/${seeded.partPaid}`);
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Send bill on WhatsApp' }).click();
  const chat = await popup;
  await chat.waitForURL(/wa\.me/);
  const url = new URL(chat.url());
  expect(url.pathname).toBe('/919811111111');
  expect(url.searchParams.get('text')).toMatch(
    /^Example Clinic: receipt OPD\/\d\d-\d\d\/\d{6} for ₹1,000\. View: http:\/\/localhost:\d+\/r\/[\w-]{43}$/
  );
});

test('an old link has expired and a made-up one does not exist', async ({ openAs }) => {
  const page = await openAs(null);
  await page.goto(`/r/${EXPIRED_TOKEN}`);
  await expect(
    page.getByText('This link has expired. Please ask the clinic for a fresh copy.')
  ).toBeVisible();
  const response = await page.goto('/r/made-up');
  expect(response!.status()).toBe(404);
  await expect(page.getByText('This link does not work.')).toBeVisible();
});

test('a bill on an IPD account takes no payment', async ({ page, seeded }) => {
  await page.goto(`/bills/${seeded.onIpdAccount}`);
  await expect(page.getByText('It is paid at discharge.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Collect/ })).toBeHidden();
});

test('only the owner can refund and cancel, with a reason', async ({
  page,
  openAs,
  seeded,
}) => {
  await page.goto(`/bills/${seeded.toCancel}`);
  await expect(page.getByRole('link', { name: 'Print' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel bill' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Refund money' })).toBeHidden();

  const owner = await openAs('owner');
  await owner.goto(`/bills/${seeded.toCancel}`);
  await owner.getByRole('button', { name: 'Refund money' }).click();
  const refund = owner.getByRole('dialog', { name: 'Refund money' });
  await refund.getByLabel('Amount given back').fill('200');
  await refund.getByLabel('Reason').fill('Charged too much');
  await refund.getByRole('button', { name: 'Refund money' }).click();
  await expect(refund).toBeHidden();
  await expect(amountOf(owner, 'Balance due')).toHaveText('₹200');

  await owner.getByRole('button', { name: 'Cancel bill' }).click();
  const cancel = owner.getByRole('dialog', { name: /^Cancel bill/ });
  await expect(cancel.getByText('Give back ₹300 by')).toBeVisible();
  await cancel.getByRole('button', { name: 'Cancel this bill' }).click();
  await expect(cancel.getByLabel('Reason')).toHaveAccessibleDescription(
    'Write the reason.'
  );
  await cancel.getByLabel('Reason').fill('Patient left');
  await cancel.getByRole('button', { name: 'Cancel this bill' }).click();
  await expect(owner.getByText('Reason: Patient left')).toBeVisible();
  await expect(owner.getByRole('button', { name: 'Cancel bill' })).toBeHidden();

  await owner.getByRole('link', { name: 'Print' }).click();
  await expect(owner.getByText('This bill was cancelled on')).toBeVisible();
});

test('a form sent from another website changes nothing', async ({ page, seeded }) => {
  const address = `/bills/${seeded.forged}`;
  await page.goto(address);
  await page.getByRole('button', { name: 'Collect ₹1,000' }).click();
  // Stops the real request on its way, to send it again as another site would.
  await page.route(`**${address}`, (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue()
  );
  const caught = page.waitForRequest((request) => request.method() === 'POST');
  await collectWindow(page).getByRole('button', { name: 'Collect ₹1,000' }).click();
  const request = await caught;
  await expect(page.getByText('The server did not answer.')).toBeVisible();
  await page.unroute(`**${address}`);
  const send = (origin: string) =>
    page.request.post(address, {
      headers: { ...request.headers(), origin },
      data: request.postDataBuffer()!,
    });

  expect((await send('https://evil.example')).ok()).toBe(false);
  await page.goto(address);
  await expect(page.getByText('Unpaid', { exact: true })).toBeVisible();

  // The same request from this site works, so it was the origin that was refused.
  expect((await send(new URL(page.url()).origin)).ok()).toBe(true);
  await page.reload();
  await expect(amountOf(page, 'Balance due')).toHaveText('₹0');
});
