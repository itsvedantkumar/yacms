import { SECTIONS } from '../../src/app/(site)/style-guide/manifest';
import { expectAccessible, expectNoSidewaysScroll } from './checks';
import { expect, test } from './fixtures';

// Signed out, as `role` is by default: the page is public.
test('the style guide shows every section and can be used by everyone', async ({
  page,
}) => {
  await page.goto('/style-guide');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Style guide');
  for (const { id, title } of SECTIONS) {
    const heading = page
      .locator(`section#${id}`)
      .getByRole('heading', { level: 2, name: title, exact: true });
    await expect(heading, id).toBeVisible();
  }
  const ids = await page
    .locator('[id]')
    .evaluateAll((all) => all.map((element) => element.id));
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  await expectAccessible(page);

  for (const width of [393, 820, 1280]) {
    await page.setViewportSize({ width, height: 852 });
    await expectNoSidewaysScroll(page);
  }
});

test('the window to collect opens for a try, and sends nothing', async ({ page }) => {
  await page.goto('/style-guide');
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url());
  });
  const section = page.locator('section#payment');
  await section.getByRole('button', { name: 'Collect ₹300 from Asha Example' }).click();
  const dialog = page.getByRole('dialog', { name: 'Collect from Asha Example' });
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Collect ₹300' }).click();
  await expect(dialog).toBeHidden();
  await expect(section.getByText('Nothing is saved in the style guide.')).toBeVisible();
  expect(sent).toEqual([]);
});

test('the list of sections follows the page and leads to each part', async ({ page }) => {
  await page.goto('/style-guide');
  const isLaptop = page.viewportSize()!.width >= 1024;
  const open = page.getByRole('button', { name: 'Sections' });
  if (!isLaptop) await open.click();
  const list = page.getByRole('navigation', {
    name: isLaptop ? 'Sections' : 'All sections',
  });
  await list.getByRole('link', { name: 'Tables' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Tables' })).toBeInViewport();
  if (isLaptop) {
    await expect(list.getByRole('link', { name: 'Tables' })).toHaveAttribute(
      'aria-current',
      'true'
    );
  } else {
    await expect(list).toBeHidden();
    await expect(page.getByRole('button', { name: 'Tables' })).toBeVisible();
  }
});
