import type { Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import { expect, main, test } from './fixtures';

test.use({ role: 'front_desk' });

/** Registers this patient and books a visit to Dr Test Two, whose fee is ₹500. */
async function bookOnly(page: Page, name: string, date?: string) {
  await page.goto('/opd/new');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByText('Female', { exact: true }).click();
  await dialog.getByLabel('Age in years').fill('34');
  await dialog.getByRole('button', { name: 'Register patient' }).click();
  await expect(dialog).toBeHidden();
  const list = page.getByRole('combobox', { name: 'Doctor' });
  if (await list.isVisible()) {
    const option = list.locator('option', { hasText: 'Dr Test Two' });
    await list.selectOption(await option.getAttribute('value'));
  } else {
    await page.getByRole('radio', { name: 'Dr Test Two' }).check();
  }
  if (date) await page.getByLabel('Date').selectOption(date);
  await page.getByRole('button', { name: 'Book only' }).click();
  await expect(page.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
}

const windowFor = (page: Page, name: string) =>
  page.getByRole('dialog', { name: `Collect from ${name}` });
const said = (page: Page) => page.locator('[data-toast]');

test('a fee is collected from its row on Home, once, and the row stays', async ({
  page,
  unique,
}) => {
  const name = unique('Collect');
  await bookOnly(page, name);
  await page.goto('/?unpaid=1');
  const row = page.getByRole('row').filter({ hasText: name });
  const collect = row.getByRole('button', { name: `Collect ₹500 from ${name}` });
  await collect.click();
  const dialog = windowFor(page, name);
  await expect(dialog.getByRole('radio', { name: 'Cash' })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(collect).toBeFocused();

  await collect.click();
  await dialog.getByRole('button', { name: 'Collect ₹500' }).dblclick();
  await expect(said(page)).toContainText(`₹500 collected from ${name}, Cash.`);
  await expect(dialog).toBeHidden();
  // Also while only unpaid fees are shown.
  await expect(row).toContainText('Paid');
  await expect(row.getByRole('link', { name })).toBeFocused();

  // Another list is made anew.
  const filter = page.getByRole('checkbox', { name: /^Fee not collected/ });
  await filter.uncheck();
  await expect(row).toContainText('Paid');
  await filter.check();
  await expect(row).toHaveCount(0);

  const print = said(page).getByRole('link', { name: 'Print bill' });
  const billPath = (await print.getAttribute('href'))!.replace('/print', '');
  await page.goto(billPath);
  await expect(main(page).locator('a[href^="/payments/"]')).toHaveCount(1);
  await expect(main(page).getByRole('button', { name: /^Collect/ })).toHaveCount(0);
});

test('a second tap where the message appears does not open it', async ({
  page,
  unique,
}) => {
  const name = unique('Twice');
  await bookOnly(page, name);
  await page.goto('/?unpaid=1');
  await page
    .getByRole('row')
    .filter({ hasText: name })
    .getByRole('button', { name: /^Collect/ })
    .click();
  // As early as a finger can be: in the moment in which it appears.
  await page.evaluate(() => {
    const toast = document.querySelector('[data-toast]')!;
    new MutationObserver((_, observer) => {
      observer.disconnect();
      toast.querySelector('a')!.click();
      document.body.setAttribute('data-tapped', '');
    }).observe(toast, { childList: true });
  });
  await windowFor(page, name).getByRole('button', { name: 'Collect ₹500' }).click();
  await expect(page.locator('body[data-tapped]')).toHaveCount(1);
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('Paid');
  await expect(said(page)).toContainText(`₹500 collected from ${name}, Cash.`);
  // After that it is a link like any other.
  await expect(async () => {
    await said(page).getByRole('link', { name: 'Print bill' }).click({ timeout: 1000 });
    await expect(page).toHaveURL(/\/bills\/\d+\/print$/, { timeout: 1000 });
  }).toPass();
});

test('a discount, a part payment and the rest: nothing typed is lost on the way', async ({
  page,
  unique,
}) => {
  test.slow();
  const name = unique('Partly');
  // Not today, whose places the tests of all files share.
  await bookOnly(page, name, istDate(new Date(Date.now() + 3 * 86_400_000)));
  await page.getByRole('link', { name: 'Collect ₹500' }).click();
  const pane = page.getByRole('region', { name: `Visit of ${name}` });
  await pane.getByRole('button', { name: 'Collect ₹500' }).click();
  const dialog = windowFor(page, name);
  await dialog.getByRole('button', { name: /^Discount, part payment/ }).click();
  const received = dialog.getByLabel('Amount received');
  await expect(received).toBeFocused();
  await dialog.getByRole('button', { name: 'Add discount' }).click();
  await dialog.getByLabel('Discount (₹)').fill('100');
  await expect(received).toHaveValue('400');
  await received.fill('150');
  await dialog.getByLabel('Cash given by patient').fill('200');
  await expect(dialog).toContainText('Give back ₹50');

  // The button names what it takes. Without a reason the server refuses.
  const send = dialog.getByRole('button', { name: 'Collect ₹150' });
  await send.click();
  const reason = dialog.getByLabel('Reason for discount');
  await expect(reason).toHaveAccessibleDescription(/.+/);
  await reason.fill('Old patient');

  await page.route('**/opd*', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.fallback()
  );
  await send.click();
  await expect(dialog).toContainText('The server did not answer.');
  await expect(received).toHaveValue('150');
  await expect(reason).toHaveValue('Old patient');
  await page.unroute('**/opd*');
  await send.click();
  await expect(said(page)).toContainText(`₹150 collected from ${name}, Cash.`);

  // What is left of the bill, by UPI with its number.
  await pane.getByRole('button', { name: 'Collect ₹250' }).click();
  await dialog.getByRole('radio', { name: 'UPI' }).check();
  await dialog.getByRole('button', { name: 'Part payment or reference number' }).click();
  await dialog.getByLabel('Reference number').fill('UPI-4711');
  await dialog.getByRole('button', { name: 'Collect ₹250' }).click();
  await expect(said(page)).toContainText(`₹250 collected from ${name}, UPI.`);
  await expect(pane.getByRole('button', { name: /^Collect/ })).toHaveCount(0);
  const print = said(page).getByRole('link', { name: 'Print bill' });
  await page.goto((await print.getAttribute('href'))!.replace('/print', ''));
  await expect(main(page)).toContainText('UPI-4711');
  await expect(main(page).locator('a[href^="/payments/"]')).toHaveCount(2);
});
