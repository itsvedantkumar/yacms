import type { Locator, Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import { expectAccessible } from './checks';
import { expect, homeTitle, main, patientIsChecked, test, USERS } from './fixtures';
import { openPath } from './screens';

test.use({ role: 'front_desk' });

/** A slow connection: the page is there, its scripts come when the result is called. */
async function holdScripts(page: Page): Promise<() => void> {
  const { promise: isReleased, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/_next/static/**/*.js*', async (route) => {
    await isReleased;
    await route.continue();
  });
  return release;
}

test('what is typed before the scripts have loaded is kept', async ({ page, unique }) => {
  const name = unique('Early');
  const loadScripts = await holdScripts(page);
  await page.goto('/patients/new', { waitUntil: 'commit' });
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByText('Female', { exact: true }).click();
  await page.getByLabel('Age in years').fill('52');
  // Sending it now would only load the page again, empty.
  const register = page.getByRole('button', { name: 'Register patient' });
  await expect(register).toBeDisabled();

  loadScripts();
  await expect(register).toBeEnabled();
  // The first change after loading draws every box again.
  await page.getByLabel('Phone number').fill('98');
  await page.getByLabel('Phone number').fill('');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
  await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();
  await expect(page.getByLabel('Age in years')).toHaveValue('52');
  await register.click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText(/^[A-Z]+-\d{6}, 52 y, Female$/)).toBeVisible();
});

test('a list and a search are kept too', async ({ page }) => {
  const loadScripts = await holdScripts(page);
  await page.goto('/ipd/new', { waitUntil: 'commit' });
  await page.getByLabel('Doctor', { exact: true }).selectOption({ index: 2 });
  await page.getByRole('combobox', { name: 'Patient', exact: true }).fill('Asha Example');
  loadScripts();
  await page.getByRole('option', { name: /Asha Example/ }).click();
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText('Asha');
  await expect(page.getByLabel('Doctor', { exact: true })).not.toHaveValue('');
});

/** Goes into this box in the moment it appears, before the page is drawn. */
const focusAtOnce = (page: Page, selector: string) =>
  page.addInitScript((wanted) => {
    new MutationObserver((_, observer) => {
      const box = document.querySelector<HTMLElement>(wanted);
      if (!box || box.closest('[hidden]')) return;
      observer.disconnect();
      box.focus();
    }).observe(document, { childList: true, subtree: true });
  }, selector);

test('the cursor stays in the search of the header while a form loads', async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await focusAtOnce(page, '[aria-label="Find a patient"]');
  // Each starts in a box of its own: by a field, by the form, and by the patient.
  for (const [path, button] of [
    ['/ipd/new', 'Admit patient'],
    ['/patients/new', 'Register patient'],
    ['/opd/new', 'Book and collect fee'],
  ] as const) {
    const loadScripts = await holdScripts(page);
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.getByRole('button', { name: button })).toBeDisabled();
    await page.keyboard.type('As');
    loadScripts();
    await expect(page.getByRole('button', { name: button })).toBeEnabled();
    await page.keyboard.type('ha');
    const search = page.getByRole('combobox', { name: 'Find a patient' });
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('Asha');
    await page.unroute('**/_next/static/**/*.js*');
  }
});

test('typing early in the second box is not moved to the first', async ({ openAs }) => {
  const page = await openAs('pharmacy');
  const loadScripts = await holdScripts(page);
  await focusAtOnce(page, 'main [role="combobox"]');
  await page.goto('/pharmacy/stock-in', { waitUntil: 'commit' });
  const medicine = page.getByRole('combobox', { name: 'Medicine' });
  await expect(medicine).toBeVisible();
  await page.keyboard.type('Parace');
  loadScripts();
  await expect(page.getByRole('option', { name: 'Paracetamol 500' })).toBeVisible();
  await expect(medicine).toBeFocused();
  await page.keyboard.type('tamol');
  await expect(medicine).toHaveValue('Paracetamol');
  await expect(page.getByLabel('Supplier')).toHaveValue('');
});

test('a form starts in its first box', async ({ page }) => {
  await page.goto('/ipd/new');
  await expect(
    page.getByRole('combobox', { name: 'Patient', exact: true })
  ).toBeFocused();
});

test('signing in works with the username typed early', async ({ openAs }) => {
  const page = await openAs(null);
  const loadScripts = await holdScripts(page);
  await page.goto('/login', { waitUntil: 'commit' });
  await page.getByLabel('Username').fill(USERS.front_desk.username);
  loadScripts();
  await page.getByLabel('Password', { exact: true }).fill(USERS.front_desk.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(homeTitle(page)).toBeVisible();
});

test('Enter before the search has answered picks the one result', async ({ page }) => {
  await page.route('**/api/patients/search*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await page.goto('/ipd/new');
  await expect(page.getByRole('button', { name: 'Admit patient' })).toBeEnabled();
  const box = page.getByRole('combobox', { name: 'Patient', exact: true });
  await box.fill('9800000002');
  await box.press('Enter');
  await expect(page.getByRole('group', { name: 'Patient' })).toContainText('Ravi Sample');
});

test('a day chosen in the calendar is shown at once, a typed one after Enter', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto('/reports/day-end');
  const day = page.getByLabel('Date', { exact: true });
  // As the calendar does it: a new value without a key.
  await expect(async () => {
    await day.fill('2026-03-04');
    await expect(page).toHaveURL(/date=2026-03-04/, { timeout: 2000 });
  }).toPass();
  await expect(page.getByRole('main')).toContainText('4 Mar 2026');

  await day.press('5');
  await day.fill('2026-03-05');
  await day.fill('2026-03-06');
  await day.press('Enter');
  await expect(page).toHaveURL(/date=2026-03-06/);
  await expect(page.getByRole('main')).toContainText('6 Mar 2026');
  await expect(day).toHaveValue('2026-03-06');
  expect(asked.filter((url) => url.includes('2026-03-05'))).toEqual([]);
});

test('on a phone "Show" is there only for a day that was typed', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/lab/bills');
  const from = page.getByLabel('From');
  const show = page.getByRole('button', { name: 'Show' });
  await expect(from).toBeVisible();
  await expect(show).toBeHidden();
  await expect(async () => {
    await from.press('5');
    await from.fill('2026-03-05');
    await expect(show).toBeVisible({ timeout: 2000 });
  }).toPass();
  await show.click();
  await expect(page).toHaveURL(/from=2026-03-05/);
  await expect(show).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(show).toBeVisible();
});

test('the choices of sex are equally wide and side by side on a small phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const places = (within: Locator) =>
    within.locator('label').evaluateAll((labels) =>
      labels.map((label) => {
        const text = label.querySelector('span span')!;
        return {
          top: label.getBoundingClientRect().top,
          width: Math.round(label.getBoundingClientRect().width),
          isInside:
            text.getBoundingClientRect().right < label.getBoundingClientRect().right,
          isOneLine: text.getBoundingClientRect().height < 30,
        };
      })
    );
  const expectOneRow = async (within: Locator) => {
    const all = await places(within);
    const { top, width } = all[0]!;
    expect(all).toEqual(Array(3).fill({ top, width, isInside: true, isOneLine: true }));
  };
  await openPath(page, '/patients/new');
  await expectOneRow(page.getByRole('radiogroup', { name: 'Sex' }));
  await page.goto('/ipd/new');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  await expectOneRow(page.getByRole('dialog').getByRole('radiogroup', { name: 'Sex' }));
});

/** Nothing lies over the field with the focus. */
const expectFocusInView = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const field = document.activeElement!;
        const { top, bottom, left } = field.getBoundingClientRect();
        return [top + 1, bottom - 1].every((y) =>
          field.contains(document.elementFromPoint(left + 9, y))
        );
      })
    )
    .toBe(true);

test('the fixed main button never covers the field with the focus', async ({
  openAs,
}) => {
  const page = await openAs('owner');
  await page.goto('/settings/clinic');
  await page.getByLabel('Clinic name').focus();
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    await expectFocusInView(page);
  }
});

test('on a phone the amount and mode stand above the button that records them', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const page = await openAs('owner');
  await page.setViewportSize({ width: 393, height: 852 });
  const bar = page.locator('[data-sticky-button]');
  const button = bar.getByRole('button');
  const amount = page.getByLabel('Amount received');
  const expectLine = async (paid: string, modes: string) => {
    await expect(button).toHaveAccessibleDescription(`Payment: ${paid}, ${modes}`);
    for (const text of [paid, modes]) {
      await expect(bar.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 });
    }
  };

  await page.goto('/opd/new');
  await expect(button).toHaveText('Book and collect fee');
  await expect(bar).not.toContainText('₹');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  const name = unique('Shown');
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByText('Female', { exact: true }).click();
  await dialog.getByLabel('Age in years').fill('34');
  await dialog.getByRole('button', { name: 'Register patient' }).click();
  const doctors = page.getByRole('combobox', { name: 'Doctor' });
  const doctor = doctors.locator('option', { hasText: 'Dr Test Two' });
  await doctors.selectOption(await doctor.getAttribute('value'));
  // The boxes for them are still below the screen.
  await expect(amount).not.toBeInViewport();
  await expectLine('₹500', 'Cash');
  await page.getByRole('radio', { name: 'UPI' }).check();
  await amount.fill('200');
  await expectLine('₹200', 'UPI');
  await page.getByRole('button', { name: 'Split the payment' }).click();
  await expectLine('₹500', 'UPI ₹200, Cash ₹300');
  await expectAccessible(page);
  // The line makes the bar taller, and the page leaves room for all of it.
  await page.getByLabel('Reference number').focus();
  await expectFocusInView(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(bar.getByText('UPI ₹200, Cash ₹300', { exact: true })).toBeHidden();
  await page.setViewportSize({ width: 393, height: 852 });
  await page.getByLabel('Date').selectOption(istDate(new Date(Date.now() + 86_400_000)));
  await expect(button).toHaveText('Book only');
  await expect(bar).not.toContainText('₹');
  await button.click();
  await page.getByRole('link', { name: 'Collect ₹500' }).click();
  await main(page).getByRole('button', { name: 'Collect ₹500' }).click();
  // In the window to collect, both stand right above the button by themselves.
  const collect = page.getByRole('dialog', { name: `Collect from ${name}` });
  await expect(collect.getByRole('radio', { name: 'Cash' })).toBeChecked();
  const send = collect.getByRole('button', { name: 'Collect ₹500' });
  await expect(send).toBeInViewport({ ratio: 1 });

  await page.goto('/opd/bill/new');
  await page.getByRole('checkbox', { name: 'ECG' }).check();
  await expectLine('₹300', 'Cash');
  await page.goto('/lab/bill/new');
  await page.getByRole('checkbox', { name: 'Urine routine' }).check();
  await expectLine('₹120', 'Cash');
  await page.goto('/pharmacy/sale/new');
  await page.getByRole('combobox', { name: 'Medicine' }).fill('Paracetamol 500');
  await page.getByRole('option', { name: 'Paracetamol 500' }).click();
  await expect(bar).not.toContainText('Cash');
  await page.getByLabel('Quantity of Paracetamol 500').fill('10');
  await expectLine('₹100', 'Cash');
});

test('after the patient comes the next field, not the button that removes them', async ({
  page,
  unique,
}) => {
  test.slow();
  const patient = page.getByRole('combobox', { name: 'Patient', exact: true });
  // A list on a phone, else the first of the cards.
  const doctor = page
    .getByRole('combobox', { name: 'Doctor' })
    .or(page.getByRole('radio', { name: /^Dr / }))
    .filter({ visible: true })
    .first();
  for (const [path, next] of [
    ['/opd/new', doctor],
    ['/opd/bill/new', page.getByRole('checkbox').first()],
    ['/ipd/new', page.getByLabel('Doctor', { exact: true })],
  ] as const) {
    const name = unique('Next');
    await page.goto(path);
    await page.getByRole('button', { name: 'Register new patient' }).click();
    const dialog = page.getByRole('dialog', { name: 'Register new patient' });
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByText('Female', { exact: true }).click();
    await dialog.getByLabel('Age in years').fill('34');
    await dialog.getByLabel('Age in years').press('Enter');
    await expect(page.getByRole('group', { name: 'Patient' })).toContainText(name);
    await expect(next, path).toBeFocused();

    await page.getByRole('button', { name: 'Change' }).click();
    await expect(patient).toBeFocused();
    await patient.fill(name);
    await page.getByRole('option', { name }).click();
    await expect(next, path).toBeFocused();
    await patientIsChecked(page);
  }
});

const DANGER = 'rgb(180, 35, 24)';

test('everything with a mistake has the red border, also the box with the focus', async ({
  page,
}) => {
  await page.goto('/patients/new');
  await page.getByRole('button', { name: 'Register patient' }).click();
  const name = page.getByLabel('Name', { exact: true });
  await expect(name).toBeFocused();
  await expect(name).toHaveCSS('border-color', DANGER);
  // The ring of the focus stands outside it.
  await expect(name).toHaveCSS('outline-offset', '2px');
  await expect(page.getByLabel('Age in years')).toHaveCSS('border-color', DANGER);
  const sexes = page.getByRole('radiogroup', { name: 'Sex' }).locator('label');
  for (const sex of await sexes.all()) {
    await expect(sex).toHaveCSS('border-color', DANGER);
  }
  await expect(page.getByLabel('Phone number')).not.toHaveCSS('border-color', DANGER);
});

test('a doctor who is missing is marked and gets the focus on every screen', async ({
  page,
}) => {
  const submit = page.getByRole('button', { name: 'Book and collect fee' });
  const patient = page.getByRole('combobox', { name: 'Patient', exact: true });
  const start = async (width: number) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/opd/new');
    await patient.fill('Asha Example');
    await page.getByRole('option', { name: /Asha Example/ }).click();
    await submit.click();
  };
  await start(1280);
  const card = page.getByRole('radiogroup', { name: 'Doctor' }).locator('label').first();
  await expect(card).toHaveCSS('border-color', DANGER);
  await expect(card.getByRole('radio')).toBeFocused();
  await start(393);
  const list = page.getByRole('combobox', { name: 'Doctor' });
  await expect(list).toHaveCSS('border-color', DANGER);
  await expect(list).toHaveAccessibleDescription('Choose the doctor.');
  await expect(list).toBeFocused();
});

test('forms without a total have the main button below the cards, as wide as they are', async ({
  openAs,
}) => {
  const page = await openAs('owner');
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const [path, button] of [
    ['/patients/new', 'Register patient'],
    ['/ipd/new', 'Admit patient'],
    ['/pharmacy/stock-in', 'Add stock'],
    ['/settings/clinic', 'Save clinic details'],
  ] as const) {
    await openPath(page, path);
    const main = page.getByRole('main');
    const place = (await main.getByRole('button', { name: button }).boundingBox())!;
    const card = (await main.locator('form section').last().boundingBox())!;
    expect({ path, x: place.x, width: place.width }).toEqual({
      ...{ path, x: card.x },
      width: 720,
    });
    expect(place.y).toBeGreaterThan(card.y + card.height);
  }
});

test('the seven days stand in one row on a tablet, each word unbroken', async ({
  openAs,
}) => {
  const page = await openAs('owner');
  await page.setViewportSize({ width: 820, height: 1000 });
  await page.goto('/settings/doctors');
  await page.getByRole('link', { name: 'Dr Test One' }).click();
  await page.getByRole('button', { name: 'Add sitting' }).click();
  const days = page.getByRole('group', { name: 'Days' }).locator('label');
  await expect(days).toHaveCount(7);
  const boxes = await days.evaluateAll((labels) =>
    labels.map((label) => {
      const { y, height } = label.getBoundingClientRect();
      return `${y} ${height}`;
    })
  );
  expect(new Set(boxes).size).toBe(1);
  // One line of text, not a taller row with a broken word in it.
  expect((await days.first().boundingBox())!.height).toBeLessThan(48);
});

test('a search that finds nobody says so without moving the page', async ({ page }) => {
  await page.goto('/ipd/new');
  const register = page.getByRole('button', { name: 'Register new patient' });
  const doctor = page.getByLabel('Doctor', { exact: true });
  const places = async () => [await register.boundingBox(), await doctor.boundingBox()];
  await expect(doctor).toBeVisible();
  const before = await places();
  await page.getByRole('combobox', { name: 'Patient', exact: true }).fill('qqqqqq');
  await expect(page.getByText('No patient found.')).toBeVisible();
  expect(await places()).toEqual(before);
});
