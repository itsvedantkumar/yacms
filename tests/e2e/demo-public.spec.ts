import type { Locator, Page } from '@playwright/test';
import { DEPLOY_URL } from '../../src/app/(site)/welcome/site';
import { cardOf, expect, homeTitle, main, openMenu, test } from './fixtures';
import { DEMO_SCREENS, openScreen } from './screens';
import { expectGoodScreen } from './shoot';

/*
 * The public demo, against a server of its own that has `DEMO_PUBLIC=1`. One address may
 * open it 20 times in 15 minutes, so these tests sign in only where they need to.
 */
test.describe.configure({ mode: 'serial' });

const BANNER = 'Public demo. Everything here is made up and erased every night.';
/** The same, signed in: below the name of the clinic. */
const MENU_LINE = 'Public demo, erased every night.';
const SWITCHED_OFF = 'This is switched off in the public demo.';

const PEOPLE = [
  { button: 'Owner', name: 'Omkar Example', number: 'Collected today' },
  { button: 'Front desk', name: 'Meera Example', number: 'Fees not collected' },
  { button: 'Doctor', name: 'Dr Demo One', number: 'To sign' },
  { button: 'Pharmacy', name: 'Farah Example', number: 'Medicines running low' },
  { button: 'Lab', name: 'Lalit Example', number: 'Samples to take' },
];

/** The frame has some words twice: for a laptop, and for a phone. */
const shown = (page: Page, words: string) =>
  page.getByText(words, { exact: true }).filter({ visible: true }).first();

async function enter(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(homeTitle(page)).toBeVisible();
}

test('a new visitor sees the front page, and the two ways on', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page).toHaveTitle('YACMS: clinic software for a small Indian clinic');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Run your clinic from one simple app'
  );
  await main(page).getByRole('link', { name: 'Put it online' }).click();
  await expect(
    page.getByRole('heading', { name: 'Put it online in three steps' })
  ).toBeInViewport();
  await expect(page.getByRole('link', { name: 'Continue on Vercel' })).toHaveAttribute(
    'href',
    DEPLOY_URL
  );
  await main(page).getByRole('link', { name: 'Try the demo' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Try the demo as' })).toBeVisible();
});

const deskButton = (page: Page, name: string) =>
  page
    .getByRole('group', { name: 'Show the app for' })
    .getByRole('radio', { name, exact: true });
/** The screens of the chosen desk. Those of the others are there, but switched off. */
const deskPictures = (page: Page) => main(page).locator('figure:not([inert])');

async function expectLoaded(pictures: Locator) {
  await expect(pictures).not.toHaveCount(0);
  for (const picture of await pictures.all()) {
    await picture.scrollIntoViewIfNeeded();
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  }
}

test('every picture of the front page loads, also the one for sharing', async ({
  page,
}) => {
  await page.goto('/');
  for (const { button } of PEOPLE) {
    await deskButton(page, button).check();
    await expectLoaded(deskPictures(page).locator('img').filter({ visible: true }));
  }
  await expectLoaded(main(page).locator('img:not(figure *)'));
  const share = page.locator('meta[property="og:image"]');
  const address = await share.getAttribute('content');
  expect(address).toMatch(/^http:\/\/localhost:\d+\//);
  expect((await page.request.get(address!)).headers()['content-type']).toBe('image/jpeg');
});

test('each desk button shows the screens of that desk', async ({ page }) => {
  await page.goto('/');
  const figure = deskPictures(page);
  await expect(deskButton(page, 'Owner')).toBeChecked();
  await expect(figure).toHaveCount(1);
  await expect(figure).toContainText('What came in today');
  await expect(figure.getByRole('img')).toHaveCount(2);

  await deskButton(page, 'Pharmacy').click();
  await expect(figure).toHaveCount(1);
  await expect(figure).toContainText(
    'What runs low, what expires soon, and sales by strip or by tablet.'
  );
  await page.keyboard.press('ArrowRight');
  await expect(deskButton(page, 'Lab')).toBeChecked();
  await expect(figure).toHaveCount(1);
  await expect(figure).toContainText('Which samples are still to be taken');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(figure.getByRole('img')).toHaveCount(1);
  await expect(figure.getByRole('img', { name: /on a phone/ })).toBeVisible();
});

test('search engines may read the front page, and other pages still need a login', async ({
  page,
}) => {
  const robots = await (await page.request.get('/robots.txt')).text();
  expect(robots).toContain('Allow: /$\n');
  expect(robots).toContain('Disallow: /\n');
  await page.goto('/patients');
  await expect(page).toHaveURL(/\/login\?next=%2Fpatients$/);
});

for (const { button, name, number } of PEOPLE) {
  test(`one click signs in as ${button}`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Try the demo' }).first().click();
    await expect(page.getByText(BANNER)).toBeVisible();
    await enter(page, button);
    await expect(shown(page, MENU_LINE)).toBeVisible();
    await expect(main(page).getByText(number).first()).toBeVisible();
    // Something of the made-up week, which has a line for everyone.
    const lines = main(page).locator('tr, li').locator('.row-link');
    await expect(lines.first()).toBeVisible();
    await openMenu(page);
    await expect(shown(page, name)).toBeVisible();
  });
}

test('a visitor signs the summary that waits, prints it and corrects it', async ({
  page,
}) => {
  test.slow();
  const signButton = main(page).getByRole('button', { name: 'Sign summary' });
  const printButton = page.getByRole('button', { name: 'Print' });
  const paper = page.locator('[data-paper]');
  /** Up to the paper. This demo has no password to ask for. */
  const sign = async () => {
    await signButton.click();
    const dialog = page.getByRole('dialog', { name: 'Sign this summary' });
    await expect(dialog).toContainText('Signing as Dr Demo One, MBBS, MD (Medicine).');
    await expect(dialog.getByLabel('Your password')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Sign summary' }).click();
    await expect(paper).toContainText('Signed by Dr Demo One');
  };
  await page.goto('/login');
  await enter(page, 'Doctor');
  const toSign = cardOf(page, 'To sign');
  const patient = await toSign.getByRole('link').innerText();
  await toSign.getByRole('link').click();
  await expect(signButton).toBeVisible();
  await expect(printButton).toHaveCount(0);
  await sign();
  await expect(paper).toContainText(patient);
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await printButton.click();
  await expect(page.locator('body[data-printed]')).toHaveCount(1);

  await page.getByRole('button', { name: 'Correct summary' }).click();
  const question = page.getByRole('dialog', { name: 'Correct this summary?' });
  await question.getByRole('button', { name: 'Correct summary' }).click();
  await page.getByLabel('Diagnosis').fill('Corrected by a visitor');
  await sign();
  await expect(paper).toContainText('Corrected summary, version 2');
  await expect(paper).toContainText('Corrected by a visitor');
  await page.goto('/');
  await expect(main(page).getByText('No summary is waiting for you.')).toBeVisible();
  const signed = cardOf(page, 'Signed');
  await expect(signed.getByRole('link', { name: patient })).toBeVisible();
});

test('passwords stay as they are, and signing out leads back to the buttons', async ({
  page,
}) => {
  await page.goto('/login');
  await enter(page, 'Owner');

  await page.goto('/change-password');
  await page.getByLabel('Current password', { exact: true }).fill('whatever it may be');
  await page.getByLabel('New password', { exact: true }).fill('mine from now on');
  await page.getByLabel('New password again', { exact: true }).fill('mine from now on');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText(SWITCHED_OFF)).toBeVisible();

  await page.goto('/settings/staff');
  await main(page).getByRole('button', { name: 'Lalit Example' }).click();
  await page.getByRole('button', { name: 'Make a new password' }).click();
  await expect(page.getByRole('dialog').getByText(SWITCHED_OFF)).toBeVisible();

  await page.reload();
  const ownerOnly = page.getByRole('checkbox', { name: /^Only the owner makes bills/ });
  await ownerOnly.click();
  await page.getByRole('button', { name: 'Only the owner from now on' }).click();
  await expect(page.getByRole('dialog').getByText(SWITCHED_OFF)).toBeVisible();
  await page.reload();
  await expect(ownerOnly).not.toBeChecked();

  await page.goto('/');
  await (await openMenu(page)).getByRole('button', { name: 'Sign out' }).click();
  await enter(page, 'Lab');
});

test('no assistant link is made, and the address for them answers nobody', async ({
  page,
}) => {
  await page.goto('/login');
  await enter(page, 'Owner');
  await page.goto('/settings/assistants');
  await main(page).getByRole('button', { name: 'Add a link' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a link' });
  await dialog.getByLabel('Name of the assistant').fill('Instinct');
  await dialog.getByRole('button', { name: 'Make the link' }).click();
  await expect(dialog.getByText(SWITCHED_OFF)).toBeVisible();
  await page.reload();
  await expect(main(page).getByText('No links yet')).toBeVisible();

  const address = `/api/assistant/${'A'.repeat(43)}`;
  const data = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  expect((await page.request.post(address, { data })).status()).toBe(404);
  expect((await page.request.get(address)).status()).toBe(404);
});

test('the demo takes no photo of a visitor', async ({ page }) => {
  await page.goto('/login');
  await enter(page, 'Front desk');
  await page.goto('/patients');
  await main(page).getByRole('table').getByRole('link').first().click();
  await main(page).getByRole('button', { name: 'Add prescription' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add prescription' });
  await expect(
    dialog.getByText('Adding photos is switched off in the public demo.')
  ).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await expect(dialog.getByRole('img')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Go back' }).click();
  await expect(dialog).toBeHidden();
});

test('a role that is not one of the five signs nobody in', async ({ page, context }) => {
  await page.goto('/login');
  const button = page.getByRole('button', { name: 'Owner', exact: true });
  await expect(button).toBeEnabled();
  await button.evaluate((element: HTMLButtonElement) => (element.value = 'admin'));
  await button.click();
  await expect(page.getByText('Not found.')).toBeVisible();
  expect(await context.cookies()).toEqual([]);
});

for (const screen of DEMO_SCREENS) {
  test(`${screen.name} can be used by everyone, at every width`, async ({ page }) => {
    await openScreen(page, screen);
    await expectGoodScreen(page, screen.name);
  });
}
