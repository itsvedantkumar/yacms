import { expectAccessible } from './checks';
import { expect, openMenu, test } from './fixtures';
import { openScreen, SCREENS } from './screens';

for (const screen of SCREENS) {
  test(`${screen.name} can be read and used by everyone`, async ({ openAs }) => {
    const page = await openAs(screen.role);
    await openScreen(page, screen);
    await expectAccessible(page);
  });
}

test('a form with mistakes and a dialog can be read by everyone', async ({ openAs }) => {
  const page = await openAs('front_desk');
  await page.goto('/opd/new');
  await page.getByRole('button', { name: 'Book and collect fee' }).click();
  await expect(page.getByText('Choose the patient.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Register new patient' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectAccessible(page);
});

test('the open menu and the open search on a phone can be read by everyone', async ({
  openAs,
}) => {
  const page = await openAs('owner');
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto('/');
  await expect(await openMenu(page)).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open the search' }).click();
  await expect(page.getByRole('searchbox', { name: 'Find a patient' })).toBeFocused();
  await expectAccessible(page);
});
