import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { openScreen, SCREENS } from './screens';

/** Contrast, labels, names, roles and the other WCAG 2.1 AA rules axe can check. */
async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const found = violations.flatMap(({ id, nodes }) =>
    nodes.map((node) => `${id}: ${node.target.join(' ')} (${node.failureSummary})`)
  );
  expect(found).toEqual([]);
}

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
