import { readFileSync } from 'node:fs';
import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { callTool, makeLink, monthIn, newAssistant, rowOf, turnOff } from './assistant';
import { expectAccessible } from './checks';
import { expect, expectNoSidewaysScroll, main, test, updateApp } from './fixtures';

test.use({ role: 'owner' });

/** As an assistant sends it. The app keeps a smaller one of its own. */
async function upload(assistant: APIRequestContext, url: string, name: string) {
  const answer = await assistant.post(`${url}/photos`, {
    headers: { 'Content-Type': 'image/webp' },
    data: readFileSync(`scripts/demo/photos/${name}.webp`),
  });
  expect(answer.status()).toBe(200);
  const { photo } = await answer.json();
  return photo as string;
}

/** Lazy images load once they are in view. */
async function expectLoaded(photo: Locator) {
  await photo.scrollIntoViewIfNeeded();
  await expect
    .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
}

/** A delivery of a new medicine with its bill, saved through a link of the pharmacy. */
async function deliverWithBill(
  page: Page,
  assistant: APIRequestContext,
  { label, medicine, pages = 1 }: { label: string; medicine: string; pages?: number }
) {
  const { ready, url } = await makeLink(page, 'Farah Example (pharmacy)', label);
  await ready.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, label)).toContainText('prescription photos');

  const pdf = await assistant.post(`${url}/photos`, {
    headers: { 'Content-Type': 'image/jpeg' },
    data: Buffer.from('%PDF-1.7 made up'),
  });
  expect(pdf.status()).toBe(415);
  expect(await pdf.text()).toContain('Send a photo as JPEG, PNG or WebP.');

  const billPhotos: string[] = [];
  while (billPhotos.length < pages) {
    billPhotos.push(await upload(assistant, url, 'supplier-bill'));
  }
  const { draft, summary } = await callTool(assistant, url, 'prepare', {
    ...{ supplier: 'Example Distributors', billPhotos },
    changes: [
      {
        type: 'stock',
        newMedicine: { name: medicine, manufacturer: 'Example Pharma' },
        ...{ batchNo: 'PH-1', expiry: monthIn(400), packSize: 15 },
        ...{ packMrp: '28', packs: 30 },
      },
    ],
  });
  expect(summary).toContain(
    `Photos of the supplier's bill, kept with this delivery: ${pages}`
  );
  await callTool(assistant, url, 'save', { draft });
  // What was kept stays.
  await turnOff(page, label, 'Farah Example');

  await page.goto('/pharmacy/medicines');
  await main(page).getByRole('link', { name: medicine }).click();
  await rowOf(page, 'PH-1').getByRole('link', { name: "Supplier's bill" }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Delivery' })).toBeVisible();
}

const billOn = (page: Page) =>
  main(page).getByRole('img', { name: "Supplier's bill, page 1 of 1" });

test('the bill of a delivery is kept with it, for the owner and the pharmacy only', async ({
  page,
  playwright,
  openAs,
  unique,
}) => {
  test.slow();
  const medicine = unique('Photomol 400');
  const assistant = await newAssistant({ playwright });
  await deliverWithBill(page, assistant, { label: unique('Bills'), medicine });
  await assistant.dispose();

  await expectLoaded(billOn(page));
  const entered = rowOf(page, medicine);
  await expect(entered).toContainText('30 packs');
  await expect(entered).toContainText('450 tablets');
  await expect(entered).toContainText('₹28 for 15');
  await expect(main(page).getByText(/^Page \d/)).toHaveCount(0);
  await expect(main(page)).toContainText(
    'From Example Distributors, entered by Farah Example'
  );
  await expect(
    main(page).getByRole('navigation', { name: 'Pharmacy' }).locator('[aria-current]')
  ).toHaveText('Medicines');
  await expectNoSidewaysScroll(page);
  // Nor inside the table, whose last column is the MRP.
  expect(
    await main(page)
      .locator('[data-table]')
      .evaluate((table) => table.scrollWidth - table.clientWidth)
  ).toBe(0);
  await expectAccessible(page);

  const address = page.url();
  const photo = (await billOn(page).getAttribute('src'))!;
  const pharmacy = await openAs('pharmacy');
  await pharmacy.goto(address);
  await expectLoaded(billOn(pharmacy));
  await expect(pharmacy.getByRole('button', { name: 'Remove' })).toHaveCount(0);

  const lab = await openAs('lab');
  await lab.goto(address);
  await expect(lab.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
  for (const role of ['lab', 'front_desk', 'doctor'] as const) {
    const other = await openAs(role);
    expect((await other.request.get(photo)).status(), role).toBe(404);
  }
  const visitor = await openAs(null);
  await visitor.goto(photo);
  await expect(visitor).toHaveURL(/\/login\?next=/);
});

test('a photo opens and is removed with the keyboard, and the log says so', async ({
  page,
  playwright,
  unique,
}) => {
  test.slow();
  const assistant = await newAssistant({ playwright });
  const medicine = unique('Keymol 400');
  await deliverWithBill(page, assistant, { label: unique('Keys'), medicine });
  await assistant.dispose();
  const address = page.url();
  const photo = (await billOn(page).getAttribute('src'))!;

  const opened = page.waitForEvent('popup');
  await main(page).getByRole('link', { name: 'Open full size' }).focus();
  await page.keyboard.press('Enter');
  const full = await opened;
  await expect(full).toHaveURL(photo);
  await full.close();

  const remove = main(page).getByRole('button', { name: 'Remove' });
  const question = page.getByRole('dialog', { name: 'Remove this photo?' });
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect(question).toContainText('It cannot be brought back.');
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(remove).toBeFocused();

  await page.keyboard.press('Enter');
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(main(page)).toContainText('This delivery was saved without one.');
  await expect(question).toBeHidden();
  expect((await page.request.get(photo)).status()).toBe(404);

  await page.goto('/reports/audit');
  const delivery = new URL(address).pathname;
  const logged = main(page).locator(`a[href="${delivery}"]`);
  await expect(logged.filter({ hasText: 'Removed a photo' })).toHaveText(
    "Removed a photo of a supplier's bill"
  );
  await expect(logged.filter({ hasText: 'Kept' })).toHaveText(
    "Kept 1 photo of a supplier's bill with a delivery"
  );
});

test('of a bill with more pages each says which it is, and a phone jumps to the entries', async ({
  page,
  playwright,
  unique,
}) => {
  test.slow();
  const assistant = await newAssistant({ playwright });
  const medicine = unique('Pagemol 400');
  const label = unique('Pages');
  await deliverWithBill(page, assistant, { label, medicine, pages: 3 });
  await assistant.dispose();

  const second = main(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('img', { name: "Supplier's bill, page 2 of 3" }) });
  await expect(second).toContainText('Page 2 of 3');
  const remove = second.getByRole('button', { name: 'Remove page 2 of 3' });
  const jump = main(page).getByRole('link', { name: 'What was entered (1 line)' });
  const isPhone = page.viewportSize()!.width < 768;
  if (isPhone) {
    for (const control of [remove, second.getByRole('link'), jump]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await jump.click();
    await expect(
      main(page).getByRole('heading', { name: 'What was entered' })
    ).toBeInViewport();
  } else {
    await expect(jump).toBeHidden();
  }
  const removed = (await second.getByRole('img').getAttribute('src'))!;
  await remove.click();
  const question = page.getByRole('dialog', { name: 'Remove this photo?' });
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(main(page).getByRole('img')).toHaveCount(2);
  await expect(main(page).locator(`img[src="${removed}"]`)).toHaveCount(0);
  await expectAccessible(page);
});

test('a photo is removed also when the app was updated in the meantime', async ({
  page,
  playwright,
  unique,
}) => {
  test.slow();
  const assistant = await newAssistant({ playwright });
  const medicine = unique('Latemol 400');
  await deliverWithBill(page, assistant, { label: unique('Late'), medicine });
  await assistant.dispose();
  await updateApp(page);
  await main(page).getByRole('button', { name: 'Remove' }).click();
  const question = page.getByRole('dialog', { name: 'Remove this photo?' });
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(main(page)).toContainText('This delivery was saved without one.');
});

test('a prescription is kept on the page of the patient whose number was given', async ({
  page,
  playwright,
  openAs,
  unique,
}) => {
  test.slow();
  const name = unique('Asha');
  const desk = await openAs('front_desk');
  await desk.goto('/patients/new');
  await expect(desk.getByLabel('Name', { exact: true })).toBeFocused();
  await desk.getByLabel('Name', { exact: true }).fill(name);
  await desk.getByText('Female', { exact: true }).click();
  await desk.getByLabel('Age in years').fill('34');
  await desk.getByRole('button', { name: 'Register patient' }).click();
  await expect(desk.getByRole('heading', { level: 1, name })).toBeVisible();
  const facts = await desk.getByText(/^[A-Z]+-\d{6}, /).innerText();
  const patientNo = facts.split(',')[0]!;
  const address = desk.url();

  const label = unique('Papers');
  const { ready, url } = await makeLink(page, 'Meera Example (front desk)', label);
  await ready.getByRole('button', { name: 'Done' }).click();
  const assistant = await newAssistant({ playwright });
  const photos = [
    await upload(assistant, url, 'prescription'),
    await upload(assistant, url, 'supplier-bill'),
  ];
  const { draft, summary } = await callTool(assistant, url, 'prepare', {
    changes: [{ type: 'prescription', patientNo, photos, writtenOn: '2026-12-01' }],
  });
  expect(summary).toContain(
    `${patientNo}, ${name}: prescription dated 2026-12-01, 2 photos.`
  );
  await desk.reload();
  await expect(desk.getByText('Nothing here yet')).toBeVisible();
  await callTool(assistant, url, 'save', { draft });
  await assistant.dispose();
  await turnOff(page, label, 'Meera Example');

  const lab = await openAs('lab');
  await lab.goto(address);
  const row = rowOf(lab, '1 Dec 2026');
  await expect(row).toContainText(`Sent by Meera Example through ${label}`);
  const pages = row.getByRole('img');
  await expect(pages).toHaveCount(2);
  for (const photo of await pages.all()) await expectLoaded(photo);
  await expect(lab.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  await expectNoSidewaysScroll(lab);
  await expectAccessible(lab);

  await page.goto(address);
  await main(page).getByRole('button', { name: 'Remove' }).first().click();
  const question = page.getByRole('dialog', { name: 'Remove this photo?' });
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(main(page).getByRole('img')).toHaveCount(1);
  await page.goto('/reports/audit');
  await expect(
    main(page).getByText(`Removed a photo of a prescription of patient ${patientNo}`)
  ).toBeVisible();
});
