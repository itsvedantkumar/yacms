import { expect, expectNoSidewaysScroll, signIn, test, USERS } from './fixtures';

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
  await expect(page.getByRole('heading', { name: 'Find a patient' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Find a patient' })).toBeVisible();
});

test('a user signs in and out again', async ({ page }) => {
  await signIn(page, 'front_desk');
  const jobs = page.getByRole('navigation', { name: 'Jobs' });
  await expect(jobs).toContainText('New OPD visit');
  await expect(jobs).not.toContainText('New sale');
  await expectNoSidewaysScroll(page);

  await page.locator('summary').click();
  await expect(page.getByRole('link', { name: 'My collection' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeHidden();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
});

test('the owner finds reports and settings under the name', async ({ openAs }) => {
  const page = await openAs('owner');
  await page.goto('/');
  await page.locator('summary').click();
  await expect(page.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeHidden();
});

test('the pharmacy may not open an OPD bill', async ({ openAs, seeded }) => {
  const page = await openAs('pharmacy');
  await page.goto(`/bills/${seeded.partPaid}`);
  await expect(page.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: /New sale/ })).toBeVisible();
});

test('an address that does not exist says so', async ({ openAs }) => {
  const page = await openAs('front_desk');
  const response = await page.goto('/nothing-here');
  expect(response!.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.goto('/bills/2147483647');
  await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
});
