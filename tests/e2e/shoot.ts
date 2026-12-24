import type { Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './checks';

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
