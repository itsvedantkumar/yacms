import type { Page } from '@playwright/test';
import { ROUTES } from '../../src/app/(app)/nav';
import { type Frame, frame } from './checks';
import { expect, main, openMenu, signIn, test } from './fixtures';
import { openPath, openScreen, type Screen, SCREENS } from './screens';

const SIZES = {
  webkit: [{ width: 390, height: 844 }],
  chromium: [
    { width: 820, height: 1180 },
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ],
};

/** The menu, also while it is closed on a small screen. */
const currentEntry = (page: Page) =>
  page.locator('dialog [data-shell=menu] [aria-current]');

const DEPARTMENT = /^(OPD|IPD|Pharmacy|Lab)$/;
const PLACES: Record<string, string | RegExp> = {
  '': 'Home',
  'change-password': 'Change password',
  patients: 'Patients',
  statement: 'Patients',
  opd: 'OPD',
  ipd: 'IPD',
  pharmacy: 'Pharmacy',
  lab: 'Lab',
  // Then how many bills.
  dues: /^Pending payments \d+ bills?$/,
  settings: 'Settings',
  bills: DEPARTMENT,
  payments: DEPARTMENT,
};

/** What the menu marks on this screen: one entry, or none where no entry fits. */
function placesOf({ name, route, role }: Screen) {
  if (route === '/not-allowed' || name === 'bill-unknown') return [];
  // Whose menu is Home only: the summaries are opened from there.
  if (role === 'doctor') return ['Home'];
  const section = route.split('/')[1]!;
  if (section === 'reports') return [role === 'owner' ? 'Reports' : 'My collection'];
  return [PLACES[section]!];
}

/** The words on every blue button outside a dialog. Runs in the page. */
function blueButtons(): string[] {
  const probe = document.body.appendChild(document.createElement('div'));
  probe.style.backgroundColor = 'var(--color-accent)';
  const blue = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return [...document.querySelectorAll('a, button')]
    .filter(
      (element) =>
        element.checkVisibility({ visibilityProperty: true }) &&
        !element.closest('dialog') &&
        getComputedStyle(element).backgroundColor === blue
    )
    .map((element) => element.textContent);
}

async function framesOf(page: Page, sizes: { width: number; height: number }[]) {
  const frames: Record<number, Frame> = {};
  for (const size of sizes) {
    await page.setViewportSize(size);
    // WebKit tells the old width for a moment.
    await page.waitForFunction((width) => window.innerWidth === width, size.width);
    frames[size.width] = await page.evaluate(frame);
  }
  return frames;
}

for (const screen of SCREENS) {
  if (!(screen.route in ROUTES)) continue;
  test(`${screen.name} has the frame of the home screen, its place in the menu and at most one blue button`, async ({
    openAs,
  }, { project }) => {
    const sizes = SIZES[project.name as keyof typeof SIZES];
    const page = await openAs(screen.role);
    await page.goto('/');
    const home = await framesOf(page, sizes);
    await openScreen(page, screen);
    const frames = await framesOf(page, sizes);
    for (const { width } of sizes) {
      const isCard = frames[width]!.headingTop === null;
      const expected = isCard ? { ...home[width], headingTop: null } : home[width];
      expect(frames[width], `${screen.name}, ${width} px`).toEqual(expected);
    }
    await expect(currentEntry(page)).toHaveText(placesOf(screen));
    for (const size of sizes) {
      await page.setViewportSize(size);
      const blue = await page.evaluate(blueButtons);
      expect(blue.length, `${size.width} px: ${blue}`).toBeLessThanOrEqual(1);
    }
  });
}

test('a bill, its paper and its receipts mark their department', async ({
  openAs,
  seeded,
}) => {
  const page = await openAs('front_desk');
  for (const [path, department] of [
    [`/bills/${seeded.partPaid}`, 'OPD'],
    [`/bills/${seeded.paid}`, 'Pharmacy'],
    [`/bills/${seeded.refundDue}`, 'IPD'],
    [`/bills/${seeded.onIpdAccount}`, 'Lab'],
    [`/bills/${seeded.onIpdAccount}/print`, 'Lab'],
    [`/payments/${seeded.depositPayment}/print`, 'IPD'],
  ] as const) {
    await page.goto(path);
    await expect(currentEntry(page), path).toHaveText([department]);
  }
  await page.goto(`/bills/${seeded.paid}`);
  const receipt = main(page).locator('a[href^="/payments/"]').first();
  await receipt.click();
  await expect(page).toHaveURL(/\/payments\/\d+\/print$/);
  await expect(currentEntry(page)).toHaveText(['Pharmacy']);
  // The next page without a place of its own does not keep that one.
  await page.goBack();
  await (await openMenu(page)).getByRole('link', { name: 'IPD' }).click();
  await expect(currentEntry(page)).toHaveText(['IPD']);
});

test('the main button beside the title is blue only on a page without its own', async ({
  openAs,
}) => {
  const page = await openAs('front_desk');
  await openPath(page, '/patients/new');
  expect(await page.evaluate(blueButtons)).toEqual(['Register patient']);
  await openPath(page, '/patients');
  expect(await page.evaluate(blueButtons)).toEqual(['Register']);
  for (const path of ['/', '/opd']) {
    await openPath(page, path);
    expect(await page.evaluate(blueButtons), path).toEqual(['New visit']);
  }
  // A dialog has a blue button of its own, and the page behind it stays as it was.
  await openPath(page, '/opd/new');
  const before = await page.evaluate(blueButtons);
  await page.getByRole('button', { name: 'Register new patient' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(blueButtons)).toEqual(before);
});

test('the owner starts a visit from Home too', async ({ openAs }) => {
  const page = await openAs('owner');
  await openPath(page, '/');
  expect(await page.evaluate(blueButtons)).toEqual(['New visit']);
  await main(page).getByRole('link', { name: 'New visit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New visit' })).toBeVisible();
});

test('the frame has the sizes of the design', async ({ openAs }) => {
  const page = await openAs('owner');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const { menu, header, title, headingTop } = await page.evaluate(frame);
  const token = (name: string) =>
    page.evaluate(
      (token) =>
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue(token)),
      name
    );
  expect(menu!.width).toBe(await token('--spacing-menu'));
  expect(menu!.height).toBe(800);
  expect(header!.height).toBe(await token('--spacing-header'));
  expect(header!.x).toBe(menu!.width);
  expect(title!.x).toBe(menu!.width + (await token('--spacing-gutter')));
  expect(headingTop).toBeGreaterThanOrEqual(header!.height);

  // No wider than people can follow a row, on the biggest screen too.
  await page.setViewportSize({ width: 1920, height: 1080 });
  const { title: wide } = await page.evaluate(frame);
  const most = (await token('--container-page')) - 2 * (await token('--spacing-gutter'));
  expect(wide!.width).toBe(most);
});

test('the menu and the search stay while the page scrolls', async ({ openAs }) => {
  const page = await openAs('owner');
  // So low that every page has to scroll.
  await page.setViewportSize({ width: 1280, height: 200 });
  await openPath(page, '/');
  await page.evaluate(() => window.scrollTo(0, 100));
  const { menu, header, title } = await page.evaluate(frame);
  expect([menu!.y, header!.y]).toEqual([0, 0]);
  expect(title!.y).toBeLessThan(0);
});

test('the first link skips the menu', async ({ openAs }) => {
  const page = await openAs('front_desk');
  await openPath(page, '/');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).not.toBeInViewport();
  await skip.focus();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(main(page)).toBeFocused();
});

test('Alt+N starts the next visit, and asks before it empties the form', async ({
  openAs,
}) => {
  const page = await openAs('front_desk');
  await openPath(page, '/');
  await page.keyboard.press('Alt+n');
  await expect(page.getByRole('heading', { level: 1, name: 'New visit' })).toBeVisible();
  const patient = page.getByRole('combobox', { name: 'Patient', exact: true });
  await expect(patient).toBeFocused();

  await patient.pressSequentially('Kiran');
  await page.keyboard.press('Alt+n');
  const question = page.getByRole('dialog', { name: 'Start again?' });
  await expect(question).toBeVisible();
  // Not behind an open dialog.
  await page.keyboard.press('Alt+n');
  await expect(question).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(patient).toHaveValue('Kiran');
});

test('a dialog with something half done is not left by Alt+N', async ({ openAs }) => {
  const page = await openAs('front_desk');
  await openPath(page, '/opd/new');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  const name = dialog.getByLabel('Name', { exact: true });
  await name.fill('Kiran');
  await page.keyboard.press('Alt+n');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(name).toHaveValue('Kiran');
});

for (const [role, title] of [
  ['pharmacy', 'New sale'],
  ['lab', 'New lab bill'],
] as const) {
  test(`Alt+N opens "${title}" for the ${role}`, async ({ openAs }) => {
    const page = await openAs(role);
    await openPath(page, '/');
    await page.keyboard.press('Alt+n');
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  });
}

test('a new screen has the focus at the start of its content', async ({
  page,
  openAs,
  seeded,
}) => {
  await signIn(page, 'front_desk');
  await expect(main(page)).toBeFocused();

  const other = await openAs('front_desk');
  await openPath(other, `/bills/${seeded.paid}`);
  await main(other).getByRole('link', { name: 'Print', exact: true }).click();
  await expect(other).toHaveURL(/\/print$/);
  await expect(main(other)).toBeFocused();
});

test.describe('on a phone', () => {
  test.use({ role: 'front_desk', viewport: { width: 390, height: 844 } });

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
    // Below the menu.
    await page.mouse.click(200, 835);
    await expect(menu).toBeHidden();

    await button.click();
    await menu.getByRole('link', { name: 'IPD' }).click();
    await expect(page).toHaveURL(/\/ipd$/);
    await expect(menu).toBeHidden();
  });

  test('the name of the clinic takes two lines, and is cut only after them', async ({
    openAs,
  }) => {
    for (const role of ['owner', 'pharmacy', 'lab'] as const) {
      const page = await openAs(role);
      await page.setViewportSize({ width: 390, height: 844 });
      await openPath(page, '/');
      const bar = (await page.evaluate(frame)).menu!.height;
      const name = page.locator('[data-shell=menu-button] p').first();
      await expect(name).toHaveText('Example Clinic');
      const isWhole = async (text: string) => {
        await name.evaluate((span, words) => (span.textContent = words), text);
        expect((await page.evaluate(frame)).menu!.height).toBe(bar);
        const { height, isCut } = await name.evaluate((span) => ({
          height: span.getBoundingClientRect().height,
          isCut:
            span.scrollHeight > span.clientHeight || span.scrollWidth > span.clientWidth,
        }));
        expect(height).toBeLessThanOrEqual(bar);
        return !isCut;
      };
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 });
        expect(await isWhole('Sharda Medical Centre'), `${role}, ${width} px`).toBe(true);
        expect(await isWhole('Sharda Medical Centre '.repeat(3))).toBe(false);
      }
    }
  });

  test('a long title is shown in full', async ({ page, unique }) => {
    await openPath(page, '/');
    const home = await page.evaluate(frame);
    const name = unique('Venkatanarasimharajuvari Subramaniam Lakshminarayanan');
    await openPath(page, '/patients/new');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByText('Male', { exact: true }).click();
    await page.getByLabel('Age in years').fill('101');
    await page.getByRole('button', { name: 'Register patient' }).click();
    const title = page.getByRole('heading', { level: 1, name });
    await expect(title).toBeVisible();
    expect(await page.evaluate(frame)).toEqual({ ...home, headingTop: null });
    const { lines, isCut, isSplit } = await title.evaluate((heading) => {
      const text = heading.firstChild as Text;
      const range = document.createRange();
      const linesOf = (from: number, to: number) => {
        range.setStart(text, from);
        range.setEnd(text, to);
        return new Set([...range.getClientRects()].map(({ top }) => top)).size;
      };
      let from = 0;
      const words = text.data.split(' ').map((word) => {
        const lines = linesOf(from, from + word.length);
        from += word.length + 1;
        return lines;
      });
      return {
        lines: linesOf(0, text.length),
        isCut:
          heading.scrollWidth > heading.clientWidth ||
          heading.scrollHeight > heading.clientHeight,
        isSplit: words.some((lines) => lines > 1),
      };
    });
    expect(lines).toBeGreaterThan(1);
    expect({ isCut, isSplit }).toEqual({ isCut: false, isSplit: false });
  });
});
