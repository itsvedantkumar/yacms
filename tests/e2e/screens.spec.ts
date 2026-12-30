import { expect, test } from './fixtures';
import { openScreen, SCREENS } from './screens';
import { shoot } from './shoot';

/*
 * Pictures of every screen, to look at: `SHOTS=1 npx playwright test screens`. They land
 * in artifacts/screens as <screen>-<width>-<project>.png.
 */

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
  ['stock-in', 'pharmacy', '/pharmacy/stock-in', 'Add stock'],
  ['lab-bill-new', 'lab', '/lab/bill/new', /^Make bill/],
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
  await page.getByRole('button', { name: /^Collect ₹/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot(page, 'dialog-collect', project.name);
  await page.getByRole('button', { name: /^Part payment or/ }).click();
  await shoot(page, 'dialog-collect-more', project.name);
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
