import type { Page } from '@playwright/test';
import { ROUTES } from '../../src/app/(app)/nav';
import { type Frame, frame } from './checks';
import { expect, main, openMenu, signIn, test } from './fixtures';
import { openPath, openScreen, type Screen, SCREENS } from './screens';

const SIZES = {
  webkit: [{ width: 393, height: 852 }],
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
  dues: 'Pending payments',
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
    frames[size.width] = await page.evaluate(frame);
  }
  return frames;
}

for (const screen of SCREENS) {
  if (!(screen.route in ROUTES)) continue;
  test(`${screen.name} has the frame of the home screen, its place in the menu and one blue button`, async ({
    openAs,
  }, { project }) => {
    const sizes = SIZES[project.name as keyof typeof SIZES];
    const page = await openAs(screen.role);
    await page.goto('/');
    const home = await framesOf(page, sizes);
    await openScreen(page, screen);
    expect(await framesOf(page, sizes), screen.name).toEqual(home);
    await expect(currentEntry(page)).toHaveText(placesOf(screen));
    for (const size of sizes) {
      await page.setViewportSize(size);
      // A doctor starts from the lists on Home, and the header has no button to give.
      const count = screen.name === 'home-doctor' ? 0 : 1;
      expect(await page.evaluate(blueButtons), `${size.width} px`).toHaveLength(count);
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

test('the main button of the header is blue again on a page without its own', async ({
  openAs,
}) => {
  const page = await openAs('front_desk');
  await openPath(page, '/patients/new');
  expect(await page.evaluate(blueButtons)).toEqual(['Register patient']);
  await openPath(page, '/patients');
  expect(await page.evaluate(blueButtons)).toEqual(['New visit']);
  // A dialog has a blue button of its own, and the page behind it stays as it was.
  await openPath(page, '/opd/new');
  const before = await page.evaluate(blueButtons);
  await page.getByRole('button', { name: 'Register new patient' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(blueButtons)).toEqual(before);
});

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

test('Alt+N is the main button of the header, and asks like it', async ({ openAs }) => {
  const page = await openAs('front_desk');
  await openPath(page, '/');
  await page.keyboard.press('Alt+n');
  await expect(page.getByRole('heading', { level: 1, name: 'New visit' })).toBeVisible();
  const patient = page.getByRole('combobox', { name: 'Patient' });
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

  test('the name of the clinic takes two lines, and is cut only after them', async ({
    openAs,
  }) => {
    for (const role of ['owner', 'pharmacy', 'lab'] as const) {
      const page = await openAs(role);
      await openPath(page, '/');
      const header = (await page.evaluate(frame)).header!.height;
      const name = page.locator('[data-shell=menu-button] span');
      await expect(name).toHaveText('Example Clinic');
      const isWhole = async (text: string) => {
        await name.evaluate((span, words) => (span.textContent = words), text);
        expect((await page.evaluate(frame)).header!.height).toBe(header);
        const { height, isCut } = await name.evaluate((span) => ({
          height: span.getBoundingClientRect().height,
          isCut:
            span.scrollHeight > span.clientHeight || span.scrollWidth > span.clientWidth,
        }));
        expect(height).toBeLessThanOrEqual(header);
        return !isCut;
      };
      for (const width of [393, 360]) {
        await page.setViewportSize({ width, height: 852 });
        expect(await isWhole('Sharda Medical Centre'), `${role}, ${width} px`).toBe(true);
        expect(await isWhole('Sharda Medical Centre '.repeat(3))).toBe(false);
      }
    }
  });

  test('a long title is shown in full, below the header', async ({ page, unique }) => {
    await openPath(page, '/');
    const home = await page.evaluate(frame);
    const name = unique('Venkatanarasimharajuvaripeta Subramaniam Lakshminarayanan');
    await openPath(page, '/patients/new');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByText('Male', { exact: true }).click();
    await page.getByLabel('Age in years').fill('101');
    await page.getByRole('button', { name: 'Register patient' }).click();
    const title = page.getByRole('heading', { level: 1, name });
    await expect(title).toBeVisible();
    expect(await page.evaluate(frame)).toEqual(home);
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
