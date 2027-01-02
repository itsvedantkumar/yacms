import type { Locator, Page } from '@playwright/test';
import jsqr from 'jsqr';
import sharp from 'sharp';
import { expectAccessible } from './checks';
import { cardOf, expect, expectNoSidewaysScroll, main, test } from './fixtures';

test.use({ role: 'front_desk' });

const WELCOME = 'Send welcome on WhatsApp';
const ASK = 'Ask for a Google review';
/** Saved by the seed. */
const LINK = 'https://example.com/review';
const randomPhone = () => `9${String(Math.random()).slice(2, 11).padEnd(9, '0')}`;

const button = (page: Page, name: string) => main(page).getByRole('button', { name });

test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route('https://wa.me/**', (route) => route.fulfill({ body: 'ok' }));
});

/** Ends on the page of the new patient. */
async function register(page: Page, name: string, phone: string) {
  await page.goto('/patients/new');
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByText('Female', { exact: true }).click();
  await page.getByLabel('Age in years').fill('34');
  await page.getByLabel('Phone number').fill(phone);
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/** Books today without the fee, for the patient whose page is open. */
async function bookToday(page: Page) {
  await main(page).getByRole('link', { name: 'New visit' }).click();
  const dropdown = page.getByRole('combobox', { name: 'Doctor' });
  const card = page.getByRole('radio', { name: 'Dr Test Two' });
  await expect(dropdown.or(card).filter({ visible: true })).toBeVisible();
  if (await dropdown.isVisible()) {
    const option = dropdown.locator('option', { hasText: 'Dr Test Two' });
    await dropdown.selectOption(await option.getAttribute('value'));
  } else await card.check();
  await page.getByRole('button', { name: 'Book only' }).click();
  await expect(page.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
}

/** Presses the button and gives the message that WhatsApp gets. */
async function messageOf(page: Page, name: string) {
  const popup = page.waitForEvent('popup');
  await button(page, name).click();
  const chat = await popup;
  await chat.waitForURL(/^https:\/\/wa\.me\//);
  const url = new URL(chat.url());
  await chat.close();
  return { to: url.pathname, text: url.searchParams.get('text') };
}

const topOf = async (part: Locator) => Math.round((await part.boundingBox())!.y);

test('a new patient is welcomed with the patient ID, and again when nothing opened', async ({
  page,
  unique,
}) => {
  const name = unique('Asha');
  const phone = randomPhone();
  await register(page, name, phone);
  const line = await page.getByText(/^[A-Z]+-\d{6}, /).innerText();
  const patientId = line.split(',')[0]!;

  // What stands in the row before the button is pressed stays where it is.
  const row = [
    page.getByRole('heading', { level: 1, name }),
    main(page).getByRole('link', { name: 'New visit' }),
    button(page, WELCOME),
  ];
  const tops = await Promise.all(row.map(topOf));

  // The tab opens within the click, before the server has answered.
  const { promise: mayAnswer, resolve: letAnswer } = Promise.withResolvers<void>();
  await page.route(/\/patients\/\d+$/, async (route) => {
    if (route.request().method() === 'POST') await mayAnswer;
    await route.continue();
  });
  const popup = page.waitForEvent('popup');
  await button(page, WELCOME).click();
  const chat = await popup;
  expect(chat.url()).toBe('about:blank');
  letAnswer();
  await chat.waitForURL(/^https:\/\/wa\.me\//);
  const url = new URL(chat.url());
  expect(url.pathname).toBe(`/91${phone}`);
  const text = url.searchParams.get('text')!;
  expect(text).toContain('Example Clinic');
  expect(text).toContain(name);
  expect(text).toContain(patientId);
  await chat.close();

  await expect(main(page).getByRole('status')).toHaveText(
    'If nothing opened, press again.'
  );
  expect(await Promise.all(row.map(topOf))).toEqual(tops);
  await expectNoSidewaysScroll(page);
  expect(await messageOf(page, WELCOME)).toEqual({ to: `/91${phone}`, text });

  await page.reload();
  await expect(main(page).getByText('All paid')).toBeVisible();
  await expect(main(page).getByRole('link', { name: 'New visit' })).toBeVisible();
  await expect(button(page, WELCOME)).toHaveCount(0);
});

test('when the message cannot be made, its tab closes and the reason is shown', async ({
  page,
  openAs,
  unique,
}) => {
  await register(page, unique('Gone'), randomPhone());
  const other = await openAs('front_desk');
  await other.goto(`${page.url()}/edit`);
  await other.getByLabel('Phone number').fill('');
  await other.getByRole('button', { name: 'Save changes' }).click();
  await expect(cardOf(other, 'Details')).toContainText('Phone numberNot given');
  await expect(button(other, WELCOME)).toHaveCount(0);

  const popup = page.waitForEvent('popup');
  await button(page, WELCOME).click();
  const chat = await popup;
  await expect(page.getByText('This patient has no phone number.')).toBeVisible();
  await expect.poll(() => chat.isClosed()).toBe(true);

  // Also when this page has to go to the sign-in, because the login has ended.
  await page.context().clearCookies();
  const second = page.waitForEvent('popup');
  await button(page, WELCOME).click();
  const blank = await second;
  await expect(page).toHaveURL(/\/login/);
  await expect.poll(() => blank.isClosed()).toBe(true);
});

test('a patient seen today is asked for a review with the saved link', async ({
  page,
  unique,
}) => {
  test.slow();
  const phone = randomPhone();
  await register(page, unique('Seen'), phone);
  await bookToday(page);
  // For a new patient the welcome can also be sent from here.
  await expect(button(page, WELCOME)).toBeVisible();
  await expectNoSidewaysScroll(page);
  const id = new URL(page.url()).searchParams.get('booked')!;
  await page.goto(`/opd?visit=${id}`);
  await expect(page.locator(`a[href*="${LINK}"]`)).toHaveCount(0);

  const { to, text } = await messageOf(page, ASK);
  expect(to).toBe(`/91${phone}`);
  expect(text).toContain(LINK);
  await expect(
    main(page).getByText(
      /^Review asked \d+:\d\d [ap]m\. If nothing opened, press again\.$/
    )
  ).toBeVisible();
  await expect(button(page, ASK)).toBeEnabled();
  await expectNoSidewaysScroll(page);

  await page.reload();
  await expect(main(page).getByText(/^Review asked \d+:\d\d [ap]m$/)).toBeVisible();
  await expect(button(page, ASK)).toHaveCount(0);
  await expect(page.locator(`a[href*="${LINK}"]`)).toHaveCount(0);
});

test('the review code holds the saved link and asks nothing', async ({
  page,
  unique,
}) => {
  test.slow();
  await register(page, unique('Scan'), randomPhone());
  await bookToday(page);
  const id = new URL(page.url()).searchParams.get('booked')!;
  await page.goto(`/opd?visit=${id}`);

  await button(page, 'Show review code').click();
  const window = page.getByRole('dialog', { name: 'Scan to write a Google review' });
  await expect(window).toBeVisible();
  const code = window.getByRole('img', { name: 'Code for a Google review' });
  // As a camera sees it, with the white around it.
  const box = (await code.boundingBox())!;
  const clip = {
    ...{ x: box.x - 16, y: box.y - 16 },
    ...{ width: box.width + 32, height: box.height + 32 },
  };
  const { data, info } = await sharp(await page.screenshot({ clip }))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const read = jsqr(new Uint8ClampedArray(data), info.width, info.height)?.data;
  expect(read).toBe(LINK);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await expect(page.locator(`a[href*="${LINK}"]`)).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(window).toBeHidden();
  await expect(button(page, ASK)).toBeVisible();
  await page.reload();
  await expect(button(page, ASK)).toBeVisible();
  await expect(main(page).getByText(/^Review asked/)).toHaveCount(0);
});

test('a visit that is cancelled or to come is not asked about', async ({
  page,
  unique,
}) => {
  test.slow();
  await register(page, unique('Left'), randomPhone());
  await bookToday(page);
  const id = new URL(page.url()).searchParams.get('booked')!;
  await page.goto(`/opd?visit=${id}`);
  await expect(button(page, ASK)).toBeVisible();
  await button(page, 'Cancel visit').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Reason').fill('Went home');
  await dialog.getByRole('button', { name: 'Cancel this visit' }).click();
  await expect(main(page).getByText('Went home').last()).toBeVisible();
  await expect(button(page, ASK)).toHaveCount(0);
});

test('the texts for patients are checked and saved in the clinic details', async ({
  openAs,
}) => {
  test.slow();
  const page = await openAs('owner');
  await page.goto('/settings/clinic');
  const link = page.getByLabel('Google review link');
  const review = page.getByLabel('Review request');
  const save = page.getByRole('button', { name: 'Save clinic details' });
  await expect(page.getByLabel('Welcome message')).toHaveValue(
    'Welcome to {clinic}, {name}. Your patient ID is {patient_id}. Please give it at every visit. Phone: {phone}'
  );

  await link.fill('www.example.com/review');
  await save.click();
  await expect(link).toHaveAccessibleDescription(
    /Enter a link that starts with https:\/\//
  );
  await expect(link).toBeFocused();
  await link.fill(LINK);
  await review.fill('Please review us');
  await save.click();
  await expect(review).toHaveAccessibleDescription(
    /Put \{link\} where the review link goes\./
  );
  await expect(review).toBeFocused();

  // Tests in other files save this form too, with what it held when they opened it.
  const typed = 'Thank you, {name}.\nPlease write a review: {link}';
  await expect(async () => {
    await page.goto('/settings/clinic');
    for (const text of [typed, `${typed} `]) {
      // Typing takes away the "Saved." of the time before.
      await review.fill(text);
      await expect(page.getByText('Saved.')).toBeHidden();
      await save.click();
      await expect(page.getByText('Saved.')).toBeVisible();
    }
    await page.reload();
    await expect(review).toHaveValue(typed, { timeout: 1000 });
    await expect(link).toHaveValue(LINK, { timeout: 1000 });
  }).toPass();
  await expectNoSidewaysScroll(page);
});
