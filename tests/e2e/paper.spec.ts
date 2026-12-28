import type { Page } from '@playwright/test';
import { expect, expectNoSidewaysScroll, test } from './fixtures';
import { type Sheet, sheetsOf } from './pdf';

test.use({ role: 'front_desk' });

const MM = 96 / 25.4;
const QUARTER = { width: 105, height: 148.5 };
const A4 = { width: 210, height: 297 };

/** Opens a paper and measures its column as the printer gets it: nothing may stick out. */
async function columnOnPaper(page: Page, path: string): Promise<number> {
  await page.goto(path);
  const paper = page.getByRole('article');
  await expect(paper).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const { width, cutOff } = await paper.evaluate((article) => ({
    width: article.getBoundingClientRect().width,
    cutOff: article.scrollWidth - article.clientWidth,
  }));
  // Browsers round the two in different ways.
  expect(cutOff, `${path} is cut off`).toBeLessThanOrEqual(1);
  return width / MM;
}

/** On the size the paper asks for, else on A4. Only Chromium can do this. */
const print = async (page: Page) =>
  sheetsOf(await page.pdf({ preferCSSPageSize: true, format: 'A4' }));

function expectSize(sheets: Sheet[], size: typeof A4) {
  for (const { width, height } of sheets) {
    expect(Math.abs(width - size.width)).toBeLessThan(0.5);
    expect(Math.abs(height - size.height)).toBeLessThan(0.5);
  }
}

/** The page number of each sheet, and nothing where a sheet has none. */
const numbersOn = (sheets: Sheet[]) =>
  sheets.map(({ text }) => /Page \d+ of \d+/.exec(text)?.[0]);

/** Repeats the last line with this name. The table around the whole sheet is before it. */
const addLines = (page: Page, name: string, count: number) =>
  page
    .getByRole('article')
    .locator('tr', { hasText: name })
    .last()
    .evaluate((first, more) => {
      for (let i = 0; i < more; i++) first.after(first.cloneNode(true));
    }, count);

test('a deposit receipt and a final bill of a stay fit on one quarter sheet', async ({
  page,
  seeded,
  browserName,
}) => {
  for (const [path, last] of [
    [`/payments/${seeded.depositPayment}/print`, 'Received by'],
    [`/bills/${seeded.refundDue}/print`, 'Billed by'],
  ] as const) {
    expect(await columnOnPaper(page, path)).toBeLessThanOrEqual(93.01);
    if (browserName === 'chromium') {
      const sheets = await print(page);
      expect(sheets).toHaveLength(1);
      expectSize(sheets, QUARTER);
      expect(sheets[0]!.text).toContain(last);
      // A number only where there is another sheet to look for.
      expect(sheets[0]!.text).not.toMatch(/Page \d/);
      expect(Math.min(...sheets[0]!.textSizes)).toBeGreaterThanOrEqual(9);
    }
  }
});

test('a long interim bill goes on, and every sheet says whose it is', async ({
  page,
  seeded,
  browserName,
}) => {
  const path = `/ipd/${seeded.longStay}/interim`;
  expect(await columnOnPaper(page, path)).toBeLessThanOrEqual(93.01);
  if (browserName === 'chromium') {
    const sheets = await print(page);
    expect(sheets).toHaveLength(2);
    expectSize(sheets, QUARTER);
    for (const { text, textSizes } of sheets) {
      // In the file the number at the foot comes before the rest of the sheet.
      expect(text).toMatch(
        /^Page \d of \dLong Stay Sample .*[A-Z]+-\d+Interim bill, ADM\/E2E\/long/
      );
      expect(Math.min(...textSizes)).toBeGreaterThanOrEqual(9);
    }
    const charged = sheets.map(({ text }) => text).join('');
    expect(charged.match(/Oxygen/g)).toHaveLength(5);
    expect(numbersOn(sheets)).toEqual(['Page 1 of 2', 'Page 2 of 2']);
    await addLines(page, 'Oxygen', 10);
    expect(numbersOn(await print(page))).toEqual([
      ...['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3'],
    ]);
  } else {
    // Safari repeats nothing on the next sheet; there the last line says it.
    await expect(page.getByRole('article').locator('footer')).toContainText(
      /Long Stay Sample webkit, [A-Z]+-\d+, Interim bill, ADM\/E2E\/long/,
      { useInnerText: true }
    );
  }
});

test('with any number of payments, the last sheet has the balance and a payment', async ({
  page,
  seeded,
  browserName,
}) => {
  await page.goto(`/payments/${seeded.depositPayment}/print`);
  const stay = await page
    .getByRole('link', { name: 'Back to the stay' })
    .getAttribute('href');
  for (const [path, payment, balance, by] of [
    [`/bills/${seeded.refundDue}/print`, 'Paid by UPI', 'Refund due', 'Billed by'],
    [`${stay}/interim`, 'Deposit by Card', 'Deposit left', 'Printed by'],
  ] as const) {
    await page.goto(path);
    const line = page.getByRole('article').getByText(payment).locator('..');
    await expect(line).toBeVisible();
    const addMore = (count: number) =>
      line.first().evaluate((first, more) => {
        for (let i = 0; i < more; i++) first.after(first.cloneNode(true));
      }, count);
    // From here on they fill a sheet, and the end comes to stand on the next.
    await addMore(20);
    for (let count = 20; count <= 40; count++) {
      if (browserName === 'chromium') {
        const { text } = (await print(page)).at(-1)!;
        for (const part of [payment, balance, by]) {
          expect(text, `${count} more payments, ${path}`).toContain(part);
        }
      }
      await addMore(1);
    }
    // In Safari nobody can see the sheets: there the lines stay in their column.
    await expectNoSidewaysScroll(page);
  }
});

test('a summary is an A4 sheet, and the sheets of a long one are numbered', async ({
  page,
  seeded,
  browserName,
}) => {
  const path = `/ipd/${seeded.signedStay}/summary`;
  expect(await columnOnPaper(page, path)).toBeLessThanOrEqual(190.01);
  const when = page
    .getByRole('article')
    .getByText('Only for fever, at most 3 times a day');
  await expect(when).toBeVisible();
  if (browserName === 'chromium') {
    const short = await print(page);
    expectSize(short, A4);
    expect(numbersOn(short)).toEqual([undefined]);
    await addLines(page, 'Paracetamol 650', 60);
    const long = await print(page);
    expectSize(long, A4);
    expect(numbersOn(long)).toEqual(['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3']);
    expect(long.at(-1)!.text).toContain('Signed by Dr Test One');
  } else {
    // Safari has no numbers. There the last line says whose paper it is.
    await expect(page.getByRole('article').locator('footer')).toContainText(
      /Signed Sample webkit, [A-Z]+-\d+, Discharge summary/,
      { useInnerText: true }
    );
  }
});

test('an OPD bill leaves the size of the paper to the printer', async ({
  page,
  seeded,
  browserName,
}) => {
  const width = await columnOnPaper(page, `/bills/${seeded.partPaid}/print`);
  expect(width).toBeLessThanOrEqual(148.01);
  if (browserName === 'chromium') {
    expect(width).toBeGreaterThan(147);
    const sheets = await print(page);
    expectSize(sheets, A4);
    expect(numbersOn(sheets)).toEqual([undefined]);
  } else {
    // The whole width of the iPhone, which is less than a paper of A5.
    expect(width).toBeCloseTo(page.viewportSize()!.width / MM, 0);
  }
});

test('a shared bill of a stay is as wide as its paper, and large enough on a phone', async ({
  page,
  openAs,
  seeded,
}) => {
  await page.goto(`/bills/${seeded.refundDue}`);
  await page.getByRole('button', { name: 'Copy link' }).click();
  const url = await page.getByLabel('Link to this receipt').inputValue();

  const patient = await openAs(null);
  await patient.goto(url);
  const sheet = patient.getByRole('article');
  await expect(sheet).toContainText('Refund due');
  await patient.setViewportSize({ width: 393, height: 852 });
  await expectNoSidewaysScroll(patient);
  await expect(sheet.getByText('Paid by UPI')).toHaveCSS('font-size', '14px');
  await patient.setViewportSize({ width: 1280, height: 800 });
  const { width } = (await sheet.boundingBox())!;
  expect(Math.abs(width / MM - QUARTER.width)).toBeLessThan(0.5);
});
