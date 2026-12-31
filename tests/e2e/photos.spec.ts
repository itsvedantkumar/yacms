import { readFileSync } from 'node:fs';
import {
  type APIRequestContext,
  devices,
  type Locator,
  type Page,
} from '@playwright/test';
import jsqr from 'jsqr';
import sharp from 'sharp';
import { callTool, makeLink, monthIn, newAssistant, rowOf, turnOff } from './assistant';
import { expectAccessible } from './checks';
import { expect, expectNoSidewaysScroll, main, test, updateApp, USERS } from './fixtures';
import { expectGoodScreen } from './shoot';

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

/** Ends on the page of the new patient. */
async function register(desk: Page, name: string) {
  await desk.goto('/patients/new');
  await expect(desk.getByLabel('Name', { exact: true })).toBeFocused();
  await desk.getByLabel('Name', { exact: true }).fill(name);
  await desk.getByText('Female', { exact: true }).click();
  await desk.getByLabel('Age in years').fill('34');
  await desk.getByRole('button', { name: 'Register patient' }).click();
  await expect(desk.getByRole('heading', { level: 1, name })).toBeVisible();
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
      .locator('[data-table] div:has(> table)')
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
  await register(desk, name);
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
  await expect(desk.getByText('None yet.')).toBeVisible();
  await callTool(assistant, url, 'save', { draft });
  await assistant.dispose();
  await turnOff(page, label, 'Meera Example');

  const lab = await openAs('lab');
  await lab.goto(address);
  const row = rowOf(lab, '1 Dec 2026');
  await expect(row).toContainText(`Added by Meera Example through ${label}`);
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

// "Add prescription"

type Upload = { name: string; mimeType: string; buffer: Buffer };
const asFile = (buffer: Buffer): Upload => ({
  ...{ name: 'slip.jpg', mimeType: 'image/jpeg', buffer },
});

/**
 * As a phone held upright makes it: 12 megapixels, lying on its side with a note to turn
 * it, and red at the top.
 */
async function phonePhoto(): Promise<Upload> {
  const top = { width: 3024, height: 600, channels: 3, background: '#f00' } as const;
  const upright = await sharp({
    create: {
      ...{ width: 3024, height: 4032, channels: 3, background: '#fff' },
      noise: { type: 'gaussian', mean: 150, sigma: 25 },
    },
  })
    .composite([{ input: { create: top }, top: 0, left: 0 }])
    .png()
    .toBuffer();
  const buffer = await sharp(upright)
    .rotate(-90)
    .jpeg({ quality: 85 })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  expect(buffer.length).toBeGreaterThan(4_000_000);
  return asFile(buffer);
}

/** A small one in this colour. */
async function slip(background: string): Promise<Upload> {
  const create = { width: 300, height: 400, channels: 3, background } as const;
  return asFile(await sharp({ create }).jpeg().toBuffer());
}

const addDialog = (page: Page) => page.getByRole('dialog', { name: 'Add prescription' });

async function openWindow(page: Page) {
  await main(page).getByRole('button', { name: 'Add prescription' }).click();
  await expect(addDialog(page)).toBeVisible();
}

/** The words go on at a desk: "on this computer". */
const CHOOSE = /^Choose a photo/;
async function choose(page: Page, button: string | RegExp, ...files: Upload[]) {
  const chooser = page.waitForEvent('filechooser');
  await addDialog(page).getByRole('button', { name: button }).click();
  await (await chooser).setFiles(files);
}

/**
 * The app gets what the page sends next and does it, but its answer is lost, or comes two
 * seconds late, or from a newer version. Not with `page.route`, where WebKit leaves the
 * files out.
 */
async function changeNextAnswer(
  page: Page,
  to: 'lost' | 'late' | 'newer'
): Promise<void> {
  await page.evaluate((to) => {
    const { fetch } = window;
    window.fetch = async (input, init) => {
      const answer = await fetch(input, init);
      if (!new Headers(init?.headers).has('next-action')) return answer;
      window.fetch = fetch;
      if (to === 'lost') throw new TypeError('Failed to fetch');
      if (to === 'late') {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        return answer;
      }
      const headers = new Headers(answer.headers);
      headers.set('x-nextjs-deployment-id', 'newer');
      return new Response(answer.body, { status: answer.status, headers });
    };
  }, to);
}

const save = (page: Page) =>
  addDialog(page).getByRole('button', { name: 'Save prescription' }).click();

/** Taller than wide, with the red edge at the top. */
async function expectUpright(photo: Locator) {
  await expectLoaded(photo);
  const [isTall, red, green] = await photo.evaluate((image: HTMLImageElement) => {
    const { naturalWidth: width, naturalHeight: height } = image;
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const [red, green] = context.getImageData(width / 2, 20, 1, 1).data;
    return [height > width, red!, green!] as const;
  });
  expect(isTall).toBe(true);
  expect(red).toBeGreaterThan(200);
  expect(green).toBeLessThan(60);
}

test('the desk adds a prescription from an ordinary phone photo', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const name = unique('Asha');
  const desk = await openAs('front_desk');
  const size = desk.viewportSize()!;
  await register(desk, name);
  await expect(main(desk).getByText('None yet.')).toBeVisible();
  await openWindow(desk);
  const dialog = addDialog(desk);
  await expect(dialog.getByText(`For ${name}, `)).toBeVisible();
  await expectGoodScreen(desk, 'patient-prescription-add');
  await desk.setViewportSize(size);

  await choose(desk, CHOOSE, await phonePhoto());
  await expectUpright(dialog.getByRole('img', { name: 'Prescription, page 1 of 1' }));
  await choose(desk, 'Add another page', await slip('#0a0'));
  await expect(dialog.getByRole('img')).toHaveCount(2);
  await expectGoodScreen(desk, 'patient-prescription-pages');
  await desk.setViewportSize(size);
  await dialog.getByLabel('Date on the prescription').fill('2026-12-01');
  await save(desk);
  await expect(dialog).toBeHidden();

  const row = rowOf(desk, '1 Dec 2026');
  await expect(row).toContainText('Added by Meera Example');
  await expect(row).not.toContainText('through');
  await expect(row.getByRole('img')).toHaveCount(2);
  await expectUpright(
    row.getByRole('img', { name: 'Prescription of 1 Dec 2026, page 1 of 2' })
  );
  await expect(main(desk).getByRole('heading', { level: 2 }).first()).toHaveText(
    'Prescriptions'
  );
  await expect(main(desk).getByText('None yet.')).toHaveCount(0);
  await expectNoSidewaysScroll(desk);
  await expectAccessible(desk);
});

test('a wrong file, a file that is too large and a lost connection say so, and nothing is half saved', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const desk = await openAs('front_desk');
  await register(desk, unique('Asha'));
  await openWindow(desk);
  const dialog = addDialog(desk);

  await choose(desk, CHOOSE, asFile(Buffer.from('%PDF-1.7 made up')));
  await expect(dialog.getByRole('alert')).toHaveText(
    'This file cannot be opened as a photo. Choose a JPEG or PNG.'
  );
  await choose(desk, CHOOSE, asFile(Buffer.alloc(50_000_001)));
  await expect(dialog.getByRole('alert')).toHaveText(
    'This file is too large. Choose a photo of at most 50 MB.'
  );

  const slips = await Promise.all(['#a00', '#0a0', '#00a', '#aa0', '#0aa'].map(slip));
  await choose(desk, CHOOSE, ...slips);
  await expect(dialog.getByRole('img')).toHaveCount(4);
  await expect(
    dialog.getByText('At most 4 pages. The other photos were left out.')
  ).toBeVisible();
  // Without scrolling to it.
  await expect(dialog.getByRole('button', { name: 'Save prescription' })).toBeInViewport({
    ratio: 1,
  });
  await expect(dialog.getByRole('button', { name: 'Add another page' })).toHaveCount(0);
  for (const place of ['4 of 4', '3 of 3', '2 of 2']) {
    await dialog.getByRole('button', { name: `Remove page ${place}` }).click();
  }
  // A wrong file leaves the other pages.
  await choose(desk, 'Add another page', asFile(Buffer.from('%PDF-1.7 made up')));
  await expect(dialog.getByRole('alert')).toContainText('cannot be opened as a photo');
  await expect(dialog.getByRole('img')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(dialog.getByRole('button', { name: CHOOSE })).toBeVisible();

  await choose(desk, CHOOSE, slips[0]!);
  await expect(dialog.getByRole('img')).toHaveCount(1);
  // As when someone leaves the window for choosing a file without one.
  await dialog
    .locator('input[type=file]')
    .last()
    .evaluate((input) => input.dispatchEvent(new Event('cancel', { bubbles: true })));
  await expect(dialog.getByRole('img')).toHaveCount(1);
  const day = dialog.getByLabel('Date on the prescription');
  const today = await day.inputValue();
  await day.fill('2030-01-01');
  await save(desk);
  await expect(day).toHaveAccessibleDescription('Choose a day up to today.');
  await expect(day).toBeFocused();
  await day.fill(today);
  await changeNextAnswer(desk, 'lost');
  await save(desk);
  await expect(dialog.getByRole('alert')).toHaveText(
    'The server did not answer. Check the internet connection and try again.'
  );
  await expect(dialog.getByRole('img')).toHaveCount(1);
  await save(desk);
  await expect(dialog).toBeHidden();
  await expect(main(desk).getByRole('img')).toHaveCount(1);
  await desk.reload();
  await expect(main(desk).getByRole('img')).toHaveCount(1);
});

test('the window stays while it saves, and says what was saved', async ({
  openAs,
  unique,
}) => {
  const desk = await openAs('front_desk');
  await register(desk, unique('Asha'));
  await openWindow(desk);
  const dialog = addDialog(desk);
  await choose(desk, CHOOSE, await slip('#a00'));
  const button = dialog.getByRole('button', { name: 'Save prescription' });
  // Where the keyboard goes on.
  await expect(button).toBeFocused();
  await dialog.getByLabel('Date on the prescription').fill('2026-12-01');
  await changeNextAnswer(desk, 'late');
  await button.click();
  await expect(dialog.getByRole('button', { name: 'Saving…' })).toBeVisible();
  await desk.keyboard.press('Escape');
  await expect(dialog.getByRole('button', { name: 'Go back' })).toBeDisabled();
  await expect(dialog).toBeHidden();
  await expect(desk.locator('[data-toast]')).toHaveText(
    'Prescription of 1 Dec 2026 saved.'
  );
});

test('another website cannot add a prescription with the login of this browser', async ({
  openAs,
  unique,
}) => {
  const desk = await openAs('front_desk');
  await register(desk, unique('Asha'));
  await openWindow(desk);
  await choose(desk, CHOOSE, await slip('#a00'));
  await expect(addDialog(desk).getByRole('img')).toHaveCount(1);
  // What the page would send is caught, and sent by hand.
  const caught = desk.evaluate(() => {
    const { promise, resolve } =
      Promise.withResolvers<[id: string, type: string, body: number[]]>();
    const { fetch } = window;
    window.fetch = async (input, init) => {
      const id = new Headers(init?.headers).get('next-action');
      // The page also loads the pages behind its links.
      if (!id) return fetch(input, init);
      const { headers, body } = new Response(init!.body);
      const bytes = new Uint8Array(await new Response(body).arrayBuffer());
      resolve([id, headers.get('content-type')!, [...bytes]]);
      throw new TypeError('Failed to fetch');
    };
    return promise;
  });
  await save(desk);
  const [id, type, body] = await caught;
  const send = (origin: string) =>
    desk.request.post(desk.url(), {
      headers: { origin, 'next-action': id, 'content-type': type },
      data: Buffer.from(body),
    });
  expect((await send('https://evil.example')).status()).toBe(500);
  await desk.reload();
  await expect(main(desk).getByText('None yet.')).toBeVisible();
  // Nothing else was wrong with it.
  expect((await send(new URL(desk.url()).origin)).status()).toBe(200);
  await desk.reload();
  await expect(main(desk).getByRole('img')).toHaveCount(1);
});

test('a prescription is saved also when the app was updated while the window was open', async ({
  openAs,
  unique,
}) => {
  const desk = await openAs('front_desk');
  await register(desk, unique('Asha'));
  await openWindow(desk);
  await choose(desk, CHOOSE, await slip('#a00'));
  await expect(addDialog(desk).getByRole('img')).toHaveCount(1);
  await changeNextAnswer(desk, 'newer');
  await save(desk);
  await expect(main(desk).getByText('Added by Meera Example')).toBeVisible();
  await expect(main(desk).getByRole('img')).toHaveCount(1);
  await expect(addDialog(desk)).toBeHidden();
});

test('the laptop notices the next photo also when one was removed while it waited', async ({
  browser,
  baseURL,
  sessionOf,
  openAs,
  unique,
}) => {
  test.slow();
  // Wide in both projects: only there the window waits for a phone.
  const desk = await browser.newContext({
    ...{ baseURL, viewport: { width: 1280, height: 800 } },
    ...{ hasTouch: false, isMobile: false },
    storageState: await sessionOf('front_desk'),
  });
  const laptop = await desk.newPage();
  await register(laptop, unique('Asha'));
  const address = laptop.url();
  const colleague = await openAs('front_desk');
  const add = async (background: string) => {
    await colleague.goto(address);
    await openWindow(colleague);
    await choose(colleague, CHOOSE, await slip(background));
    await save(colleague);
    await expect(addDialog(colleague)).toBeHidden();
  };
  const nextCount = () =>
    laptop.waitForResponse((answer) => answer.request().method() === 'POST');
  await add('#a00');

  await laptop.reload();
  const firstCount = nextCount();
  await openWindow(laptop);
  await firstCount;
  const owner = await openAs('owner');
  await owner.goto(address);
  await main(owner).getByRole('button', { name: 'Remove' }).click();
  const question = owner.getByRole('dialog', { name: 'Remove this photo?' });
  await question.getByRole('button', { name: 'Remove' }).click();
  await expect(main(owner).getByText('None yet.')).toBeVisible();
  // The first of the two may have been counted before the photo was gone.
  await nextCount();
  await nextCount();
  await expect(addDialog(laptop)).toBeVisible();

  await add('#0a0');
  await expect(addDialog(laptop)).toBeHidden();
  await expect(laptop.locator('[data-toast]')).toHaveText(
    'The photo from the phone is saved.'
  );
  await expect(main(laptop).getByRole('img')).toHaveCount(1);
  await desk.close();
});

test('the code on the laptop opens the patient on a phone, and the photo then shows on the laptop by itself', async ({
  browser,
  baseURL,
  sessionOf,
  unique,
}) => {
  test.slow();
  const session = await sessionOf('front_desk');
  // Said out loud: a new context otherwise inherits the phone of the project.
  const desktop = {
    ...{ baseURL, viewport: { width: 1280, height: 800 } },
    ...{ hasTouch: false, isMobile: false },
  };
  const isWebKit = browser.browserType().name() === 'webkit';
  const mobile = { ...devices[isWebKit ? 'iPhone 14' : 'Pixel 7'], baseURL };
  const nobody = { cookies: [], origins: [] };
  const desk = await browser.newContext({ ...desktop, storageState: session });
  const pocket = await browser.newContext({ ...mobile, storageState: session });
  const stranger = await browser.newContext({ ...mobile, storageState: nobody });

  const laptop = await desk.newPage();
  await register(laptop, unique('Asha'));
  const address = laptop.url();
  await openWindow(laptop);
  const code = addDialog(laptop).getByRole('img', {
    name: "Code for the phone's camera",
  });
  // As a camera sees it, with the white around it.
  const box = (await code.boundingBox())!;
  const clip = {
    ...{ x: box.x - 16, y: box.y - 16 },
    ...{ width: box.width + 32, height: box.height + 32 },
  };
  const { data, info } = await sharp(await laptop.screenshot({ clip }))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const read = jsqr(new Uint8ClampedArray(data), info.width, info.height)?.data;
  expect(read).toBe(`${address}?add=prescription`);

  const phone = await pocket.newPage();
  await phone.goto(read!);
  await expect(addDialog(phone)).toBeVisible();
  await expect(phone).toHaveURL(address);
  await expect(addDialog(phone).getByRole('img')).toHaveCount(0);
  await choose(phone, 'Take photo', await slip('#a00'));
  await save(phone);
  await expect(main(phone).getByText('Added by Meera Example')).toBeVisible();
  // Loading the page again does not open the window again.
  await phone.reload();
  await expect(main(phone).getByRole('img')).toHaveCount(1);
  await expect(addDialog(phone)).toBeHidden();

  await expect(addDialog(laptop)).toBeHidden();
  await expect(main(laptop).getByRole('img')).toHaveCount(1);
  await expect(laptop.locator('[data-toast]')).toHaveText(
    'The photo from the phone is saved.'
  );

  const other = await stranger.newPage();
  await other.goto(read!);
  await expect(other).toHaveURL(/\/login\?next=/);
  await expect(other.getByText(/Asha/)).toHaveCount(0);
  await other.getByLabel('Username').fill(USERS.front_desk.username);
  await other.getByLabel('Password', { exact: true }).fill(USERS.front_desk.password);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    addDialog(other).getByRole('button', { name: 'Take photo' })
  ).toBeVisible();
  await expect(other).toHaveURL(address);
  for (const context of [desk, pocket, stranger]) await context.close();
});
