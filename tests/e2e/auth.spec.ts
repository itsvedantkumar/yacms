import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectAccessible, expectOnScale } from './checks';
import {
  expect,
  expectNoSidewaysScroll,
  homeTitle,
  main,
  openMenu,
  signIn,
  temporaryPassword,
  test,
  USERS,
} from './fixtures';

/** The owner adds a lab login, whose temporary password this returns. */
async function addStaff(owner: Page, fullName: string, username: string) {
  await owner.goto('/settings/staff');
  await owner.getByRole('button', { name: 'Add staff' }).click();
  const dialog = owner.getByRole('dialog');
  await dialog.getByLabel('Full name').fill(fullName);
  await dialog.getByLabel('Username').fill(username);
  await dialog.getByText('Lab: lab bills').click();
  await dialog.getByRole('button', { name: 'Add staff' }).click();
  await expect(dialog.getByRole('heading', { name: 'Login is ready' })).toBeVisible();
  return temporaryPassword(dialog);
}

async function sendLogin(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('a wrong password is refused with one message', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Username').fill(USERS.lab.username);
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Wrong username or password.')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('signed out, a screen or a search leads to the login page', async ({ page }) => {
  await page.goto('/patients');
  await expect(page).toHaveURL(/\/login\?next=%2Fpatients$/);
  const search = await page.request.post('/api/patients/search', {
    data: { q: 'asha' },
    maxRedirects: 0,
  });
  expect(search.status()).toBe(307);
  expect(search.headers().location).toContain('/login');
});

test('a password copied with a space around it still signs in', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Username').fill(` ${USERS.lab.username} `);
  await page.getByLabel('Password', { exact: true }).fill(` ${USERS.lab.password} `);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(homeTitle(page)).toBeVisible();
});

test('a login page left open during an update says so and works after a reload', async ({
  page,
}) => {
  await page.goto('/login');
  // What the browser sends when the page came from an older version of the app.
  await page.route('**/login', (route) =>
    route.request().method() === 'POST'
      ? route.continue({
          headers: { ...route.request().headers(), 'next-action': `60${'0'.repeat(40)}` },
        })
      : route.continue()
  );
  await page.getByLabel('Username').fill(USERS.lab.username);
  await page.getByLabel('Password', { exact: true }).fill(USERS.lab.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('The app was updated')).toBeVisible();

  await page.unroute('**/login');
  await page.getByRole('button', { name: 'Reload the page' }).click();
  await expect(page.getByText('The app was updated')).toBeHidden();
  await page.getByLabel('Username').fill(USERS.lab.username);
  await page.getByLabel('Password', { exact: true }).fill(USERS.lab.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(homeTitle(page)).toBeVisible();
});

test('a clinic has no front page and no sign-in without a password', async ({
  page,
  context,
}) => {
  expect((await page.goto('/welcome'))!.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();

  // The action of the public demo is in every build, so a stranger can send it here.
  type Actions = { node: Record<string, { exportedName: string }> };
  const { node: actions }: Actions = JSON.parse(
    readFileSync('.next/server/server-reference-manifest.json', 'utf8')
  );
  const [demoSignIn] = Object.entries(actions).find(
    ([, { exportedName }]) => exportedName === 'demoSignIn'
  )!;
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Try the demo as' })).toBeHidden();
  await page.route('**/login', (route) =>
    route.request().method() === 'POST'
      ? route.continue({
          headers: { ...route.request().headers(), 'next-action': demoSignIn },
        })
      : route.continue()
  );
  await page.locator('form').evaluate((form) => {
    const role = Object.assign(document.createElement('input'), { value: 'owner' });
    role.name = 'role';
    form.append(role);
  });
  // Without these the browser would not send the form at all.
  await page.getByLabel('Username').fill('anyone');
  await page.getByLabel('Password', { exact: true }).fill('any password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Not found.')).toBeVisible();
  expect(await context.cookies()).toEqual([]);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
});

test('a user signs in and out again', async ({ page }) => {
  await signIn(page, 'front_desk');
  await expectNoSidewaysScroll(page);
  const menu = await openMenu(page);
  // Beside the search on a laptop, in the open menu on a phone.
  const person = page
    .locator('[data-shell=header], dialog[open]')
    .getByText(USERS.front_desk.name, { exact: true })
    .filter({ visible: true });
  await expect(person).toHaveCount(1);
  await expect(person.locator('..')).toContainText('front desk');
  await menu.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
});

const MENUS = {
  owner: {
    links: [
      ['Home', '/'],
      ['Patients', '/patients'],
      ['OPD', '/opd'],
      ['IPD', '/ipd'],
      ['Pharmacy', '/pharmacy'],
      ['Lab', '/lab'],
      ['Pending payments', '/dues'],
      ['Reports', '/reports'],
      ['Settings', '/settings/clinic'],
    ],
    buttons: ['Day-end collection', 'Register', 'New visit'],
  },
  front_desk: {
    links: [
      ['Home', '/'],
      ['Patients', '/patients'],
      ['OPD', '/opd'],
      ['IPD', '/ipd'],
      ['Pharmacy', '/pharmacy/bills'],
      ['Lab', '/lab/bills'],
      ['Pending payments', '/dues'],
      ['My collection', '/reports/day-end'],
    ],
    buttons: ['Register', 'New visit'],
  },
  pharmacy: {
    links: [
      ['Home', '/'],
      ['Patients', '/patients'],
      ['IPD', '/ipd'],
      ['Pharmacy', '/pharmacy'],
      ['My collection', '/reports/day-end'],
    ],
    buttons: ['Add stock', 'New sale'],
  },
  lab: {
    links: [
      ['Home', '/'],
      ['Patients', '/patients'],
      ['IPD', '/ipd'],
      ['Lab', '/lab'],
      ['My collection', '/reports/day-end'],
    ],
    buttons: ['New lab bill'],
  },
} as const;

for (const role of ['owner', 'front_desk', 'pharmacy', 'lab'] as const) {
  test(`the menu, the header and Home of ${role} hold what that login may open`, async ({
    openAs,
  }) => {
    const page = await openAs(role);
    await page.goto('/');
    const header = page.getByRole('banner');
    await expect(header.getByRole('combobox', { name: 'Find a patient' })).toBeVisible();
    await expect(header.getByRole('link')).toHaveCount(0);
    const buttons = page.locator('[data-page-actions]').getByRole('link');
    await expect(buttons).toHaveText([...MENUS[role].buttons]);
    const links = (await openMenu(page)).getByRole('link');
    const found = await links.evaluateAll((all) =>
      all.map((link) => [
        // Without the number of bills.
        link.textContent.replace(/ \d+ bills?$/, ''),
        link.getAttribute('href'),
      ])
    );
    expect(found).toEqual([
      ...MENUS[role].links,
      ['Change password', '/change-password'],
    ]);
  });
}

test('the menu marks the section, also on a screen deep inside it', async ({
  openAs,
}) => {
  const page = await openAs('owner');
  await page.goto('/settings/staff');
  const current = (await openMenu(page)).locator('[aria-current]');
  await expect(current).toHaveText(['Settings']);
  await page.goto('/reports/day-end');
  await openMenu(page);
  await expect(current).toHaveText(['Reports']);
});

test('the menu leads to the page to change the password', async ({ openAs }) => {
  const page = await openAs('lab');
  await page.goto('/');
  await (await openMenu(page)).getByRole('link', { name: 'Change password' }).click();
  await expect(page.getByRole('heading', { name: 'Change password' })).toBeVisible();
  await page.getByLabel('Current password', { exact: true }).fill('not-the-password');
  await page.getByLabel('New password', { exact: true }).fill('another long password');
  await page
    .getByLabel('New password again', { exact: true })
    .fill('not the same password');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('The two new passwords are not the same.')).toBeVisible();
  // It is a page like any other, and that for a temporary password is closed.
  await expect((await openMenu(page)).locator('[aria-current]')).toHaveText([
    'Change password',
  ]);
  await page.goto('/choose-password');
  await expect(page).toHaveURL('/');
});

test('a temporary password opens nothing until it is replaced', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const username = unique('tara').toLowerCase().replaceAll(' ', '');
  const password = await addStaff(
    await openAs('owner'),
    unique('Tara Example'),
    username
  );

  const page = await openAs(null);
  await sendLogin(page, username, password);
  await expect(page).toHaveURL('/choose-password');
  for (const path of ['/', '/lab', '/not-allowed', '/change-password']) {
    await page.goto(path);
    await expect(page).toHaveURL('/choose-password');
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Choose a new password'
  );
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('banner')).toHaveCount(0);
  await expectAccessible(page);
  await expectOnScale(page);
  await expectNoSidewaysScroll(page);

  await page.getByLabel('Current password', { exact: true }).fill(password);
  await page.getByLabel('New password', { exact: true }).fill('my own secret 1');
  await page.getByLabel('New password again', { exact: true }).fill('my own secret 1');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(homeTitle(page)).toBeVisible();
});

test('strangers who guess cannot keep someone out of a browser they have used', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const username = unique('nila').toLowerCase().replaceAll(' ', '');
  const password = await addStaff(
    await openAs('owner'),
    unique('Nila Example'),
    username
  );
  /** As from another place: the address that a hosting service passes on. */
  const moveTo = (page: Page, place: string) =>
    page.setExtraHTTPHeaders({ 'x-real-ip': `${place} of ${username}` });

  const phone = await openAs(null);
  await moveTo(phone, 'clinic');
  await sendLogin(phone, username, password);
  await expect(phone).toHaveURL('/choose-password');
  await phone.getByRole('button', { name: 'Sign out' }).click();
  await expect(phone).toHaveURL(/\/login$/);

  const stranger = await openAs(null);
  await moveTo(stranger, 'far away');
  for (let i = 0; i < 5; i++) {
    await sendLogin(stranger, username, 'a wrong guess');
    await expect(stranger.getByText('Wrong username or password.')).toBeVisible();
  }
  await sendLogin(stranger, username, password);
  await expect(stranger.getByText('Too many wrong tries.')).toBeVisible();

  await moveTo(phone, 'mobile data');
  await sendLogin(phone, username, password);
  await expect(phone).toHaveURL('/choose-password');
});

test('the pharmacy may not open an OPD bill', async ({ openAs, seeded }) => {
  const page = await openAs('pharmacy');
  await page.goto(`/bills/${seeded.partPaid}`);
  await expect(page.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
  await main(page).getByRole('link', { name: 'Home' }).click();
  await expect(homeTitle(page)).toBeVisible();
});

test('an address that does not exist says so', async ({ openAs }) => {
  const page = await openAs('front_desk');
  const response = await page.goto('/nothing-here');
  expect(response!.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  for (const [path, message] of [
    ['/bills/2147483647', 'Bill not found'],
    ['/patients/2147483647', 'Patient not found'],
    ['/payments/2147483647/print', 'Receipt not found'],
    ['/opd/sittings/2147483647/print', 'There is nothing here'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
    await expect(main(page).getByText(message)).toBeVisible();
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Home' })).toBeVisible();
  }
});
