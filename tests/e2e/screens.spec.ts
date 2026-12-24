import type { Page } from '@playwright/test';
import { expect, expectNoSidewaysScroll, test } from './fixtures';
import { openScreen, SCREENS } from './screens';

/*
 * Pictures of every screen, to look at: `SHOTS=1 npx playwright test screens`. They land
 * in artifacts/screens as <screen>-<width>-<browser>.png.
 */

const PHONES = [
  { width: 360, height: 740 },
  { width: 393, height: 852 },
];
const BIGGER = [
  { width: 820, height: 1180 },
  { width: 1180, height: 820 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

/** Browsers cannot take a picture taller than 32,767 px, and nobody looks that far. */
const MAX_HEIGHT = 8000;

async function shoot(page: Page, name: string, browser: string) {
  for (const size of browser === 'webkit' ? PHONES : [...PHONES, ...BIGGER]) {
    await page.setViewportSize(size);
    const path = `artifacts/screens/${name}-${size.width}-${browser}.png`;
    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    const height = Math.min(pageHeight, MAX_HEIGHT);
    const clip = { x: 0, y: 0, width: size.width, height };
    await page.screenshot({ path, fullPage: true, clip });
    await expectNoSidewaysScroll(page);
  }
}

for (const screen of SCREENS) {
  test(screen.name, async ({ openAs }, { project }) => {
    const page = await openAs(screen.role);
    await openScreen(page, screen);
    await shoot(page, screen.name, project.name);
  });
}

const EMPTY_FORMS = [
  ['patient-new', 'front_desk', '/patients/new', 'Register patient'],
  ['opd-new', 'front_desk', '/opd/new', 'Book and collect fee'],
  ['opd-bill-new', 'front_desk', '/opd/bill/new', 'Make bill'],
  ['ipd-new', 'front_desk', '/ipd/new', 'Admit patient'],
  ['sale-new', 'pharmacy', '/pharmacy/sale/new', /^Make bill/],
  ['stock-in', 'pharmacy', '/pharmacy/stock-in', 'Save stock'],
  ['lab-bill-new', 'lab', '/lab/bill/new', /^Save lab bill/],
] as const;

for (const [name, role, path, button] of EMPTY_FORMS) {
  test(`${name} with mistakes`, async ({ openAs }, { project }) => {
    const page = await openAs(role);
    await page.goto(path);
    await page.getByRole('button', { name: button }).click();
    await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
    await shoot(page, `${name}-errors`, project.name);
  });
}

test('dialogs', async ({ openAs }, { project }) => {
  const page = await openAs('front_desk');
  await openScreen(
    page,
    SCREENS.find(({ name }) => name === 'bill')!
  );
  await page.getByRole('button', { name: 'Take payment' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot(page, 'dialog-payment', project.name);
  await page.goto('/opd/new');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot(page, 'dialog-register', project.name);
});

test('a very long name', async ({ openAs, unique }, { project }) => {
  test.slow();
  const page = await openAs('front_desk');
  await page.goto('/patients/new');
  const name = unique('Venkatanarasimharajuvaripeta Subramaniam Lakshminarayanan');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByText('Male', { exact: true }).click();
  await page.getByLabel('Age in years').fill('101');
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await shoot(page, 'patient-long', project.name);
  const id = page.url().split('/').pop();
  await page.goto(`/opd/new?patient=${id}`);
  await shoot(page, 'opd-new-long', project.name);
  await page.goto('/patients');
  await shoot(page, 'patients-long', project.name);
  await page.goto(`/statement/${id}`);
  await shoot(page, 'statement-long', project.name);
});
