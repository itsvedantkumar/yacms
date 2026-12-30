import { type Page, test } from '@playwright/test';
import { expectAccessible, expectNoSidewaysScroll, expectOnScale } from './checks';

const PHONES = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
];
const BIGGER = [
  { width: 820, height: 1180 },
  { width: 1180, height: 820 },
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

/** Browsers cannot take a picture taller than 32,767 px, and nobody looks that far. */
const MAX_HEIGHT = 8000;

/**
 * What `SCREENS` get from a spec for each check, in one go, for a screen that only one spec
 * can open. With `SHOTS` it is also pictured.
 */
export async function expectGoodScreen(page: Page, name: string): Promise<void> {
  await expectAccessible(page);
  await expectOnScale(page);
  for (const width of [393, 820, 1280]) {
    await page.setViewportSize({ width, height: 852 });
    await expectNoSidewaysScroll(page);
  }
  if (process.env.SHOTS) await shoot(page, name, test.info().project.name);
}

/** A picture at every width. The WebKit project is an iPhone, so it has no wide ones. */
export async function shoot(page: Page, name: string, project: string): Promise<void> {
  for (const size of project === 'webkit' ? PHONES : [...PHONES, ...BIGGER]) {
    await page.setViewportSize(size);
    const path = `artifacts/screens/${name}-${size.width}-${project}.png`;
    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    const height = Math.min(pageHeight, MAX_HEIGHT);
    const clip = { x: 0, y: 0, width: size.width, height };
    await page.screenshot({ path, fullPage: true, clip });
    await expectNoSidewaysScroll(page);
  }
}
