import type { Page } from '@playwright/test';
import { ROUTES } from '../../src/app/(app)/nav';
import { expect, main, openMenu, test } from './fixtures';
import { openPath, openScreen, SCREENS } from './screens';

const SIZES = {
  webkit: [{ width: 393, height: 852 }],
  chromium: [
    { width: 820, height: 1180 },
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ],
};

/** Where the frame of the page is, and how its title looks. Runs in the page. */
function frame() {
  const boxOf = (part: string) => {
    const shown = [...document.querySelectorAll(`[data-shell=${part}]`)].find(
      (element) => element.getClientRects().length > 0
    );
    if (!shown) return null;
    const { x, y, width, height } = shown.getBoundingClientRect();
    return { x, y, width, height };
  };
  const title = document.querySelector('[data-shell=title] h1');
  const { font, letterSpacing, color } = getComputedStyle(title ?? document.body);
  return {
    menu: boxOf('menu') ?? boxOf('menu-button'),
    header: boxOf('header'),
    title: boxOf('title'),
    font: title && [font, letterSpacing, color].join(' '),
  };
}

async function framesOf(page: Page, sizes: { width: number; height: number }[]) {
  const frames: Record<number, ReturnType<typeof frame>> = {};
  for (const size of sizes) {
    await page.setViewportSize(size);
    frames[size.width] = await page.evaluate(frame);
  }
  return frames;
}

for (const screen of SCREENS) {
  if (!(screen.route in ROUTES)) continue;
  test(`${screen.name} has the frame of the home screen`, async ({ openAs }, {
    project,
  }) => {
    const sizes = SIZES[project.name as keyof typeof SIZES];
    const page = await openAs(screen.role);
    await page.goto('/');
    const home = await framesOf(page, sizes);
    await openScreen(page, screen);
    expect(await framesOf(page, sizes), screen.name).toEqual(home);
  });
}

test('the frame has the sizes of the design', async ({ openAs }) => {
  const page = await openAs('owner');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const { menu, header, title } = await page.evaluate(frame);
  const token = (name: string) =>
    page.evaluate(
      (token) =>
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue(token)),
      name
    );
  expect(menu!.width).toBe(await token('--spacing-menu'));
  expect(menu!.height).toBe(800);
  expect(header!.height).toBe(await token('--spacing-header'));
  expect(title!.height).toBe(header!.height);
  expect(title!.y).toBe(header!.y);
  expect(title!.x).toBe(menu!.width);
  expect(title!.x + title!.width).toBe(header!.x);
});

test('the title and the header stay while the page scrolls', async ({ openAs }) => {
  const page = await openAs('owner');
  // So low that every page has to scroll.
  await page.setViewportSize({ width: 1280, height: 200 });
  await openPath(page, '/');
  await page.evaluate(() => window.scrollTo(0, 100));
  const { menu, header, title } = await page.evaluate(frame);
  expect([menu!.y, header!.y, title!.y]).toEqual([0, 0, 0]);
});

test('the first link skips the menu', async ({ openAs }) => {
  const page = await openAs('front_desk');
  await page.goto('/');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).not.toBeInViewport();
  await skip.focus();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(main(page)).toBeFocused();
});

test.describe('on a phone', () => {
  test.use({ role: 'front_desk', viewport: { width: 393, height: 852 } });

  test('the menu opens, closes in every way and gives the focus back', async ({
    page,
  }) => {
    await page.goto('/');
    const button = page.getByRole('button', { name: 'Menu', exact: true });
    const menu = await openMenu(page);
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();

    await button.click();
    await page.getByRole('button', { name: 'Close the menu' }).click();
    await expect(menu).toBeHidden();

    await button.click();
    await expect(menu).toBeVisible();
    // Beside the drawer, and not on the scroll bar that a browser on Linux has.
    await page.mouse.click(330, 700);
    await expect(menu).toBeHidden();

    await button.click();
    await menu.getByRole('link', { name: 'IPD' }).click();
    await expect(page).toHaveURL(/\/ipd$/);
    await expect(menu).toBeHidden();
  });

  test('the search opens over the header and finds a patient', async ({ page }) => {
    await page.goto('/ipd');
    const button = page.getByRole('button', { name: 'Open the search' });
    const box = page.getByRole('searchbox', { name: 'Find a patient' });
    await expect(box).toBeHidden();
    await button.click();
    await expect(box).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(box).toBeHidden();
    await expect(button).toBeFocused();

    await button.click();
    await box.fill('Asha Example');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/patients\?q=Asha/);
    await expect(page.getByText('Asha Example').first()).toBeVisible();
    await expect(box).toBeHidden();
  });
});
