import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import { expectAccessible } from './checks';
import { expect, expectNoSidewaysScroll, main, test, updateApp } from './fixtures';

// Both browsers make links in one list, so each test looks only at its own.
test.use({ role: 'owner' });

const rowOf = (page: Page, label: string) =>
  main(page).getByRole('row').filter({ hasText: label });

/** Ends with the message on screen, and returns it with the address in it. */
async function makeLink(
  page: Page,
  person: string,
  label: string,
  { isUpdated = false } = {}
) {
  await page.goto('/settings/assistants');
  if (isUpdated) await updateApp(page);
  await page.getByRole('button', { name: 'Add a link' }).click();
  const form = page.getByRole('dialog', { name: 'Add a link' });
  await form.getByLabel('For').selectOption({ label: person });
  await form.getByLabel('Name of the assistant').fill(label);
  await form.getByRole('button', { name: 'Make the link' }).click();
  const ready = page.getByRole('dialog', { name: 'Link is ready' });
  await expect(ready).toBeVisible();
  const message = await ready.getByLabel('Message for the assistant').inputValue();
  const [url] = /http\S+\/api\/assistant\/[\w-]{43}(?= )/.exec(message) ?? [];
  expect(message).toContain('Clinic app of Example Clinic (private): http');
  return { ready, message, url: url! };
}

async function turnOff(page: Page, label: string, person: string) {
  await rowOf(page, label).getByRole('button', { name: 'Turn off' }).click();
  const question = page.getByRole('dialog', {
    name: `Turn off the link ${label} of ${person}?`,
  });
  await expect(question).toContainText(
    'It stops working at once and cannot be turned on again.'
  );
  await question.getByRole('button', { name: 'Turn off' }).click();
  await expect(rowOf(page, label)).toContainText('Turned off');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(rowOf(page, label).getByRole('button')).toHaveCount(0);
}

/** As an assistant sends it: with the link and no login. */
const send = (
  assistant: APIRequestContext,
  url: string,
  method: string,
  params: object
) =>
  assistant.post(url, {
    headers: { Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: randomUUID(), method, params },
  });

async function callTool(
  assistant: APIRequestContext,
  url: string,
  name: string,
  input: object
) {
  const answer = await send(assistant, url, 'tools/call', { name, arguments: input });
  expect(answer.status()).toBe(200);
  const { result } = await answer.json();
  expect(result.isError ?? false, JSON.stringify(result.content)).toBe(false);
  return result.structuredContent;
}

/** `02/2028`, as printed on a pack. */
function monthIn(days: number): string {
  const [year, month] = istDate(new Date(Date.now() + days * 86_400_000)).split('-');
  return `${month}/${year}`;
}

test('a link is shown also when the app was updated in the meantime', async ({
  page,
  unique,
}) => {
  const label = unique('Late');
  const { ready } = await makeLink(page, 'Farah Example (pharmacy)', label, {
    isUpdated: true,
  });
  await page.waitForLoadState('networkidle');
  await expect(ready).toBeVisible();
  await ready.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, label)).toContainText('Working');
});

test('an assistant adds stock through its link, until the owner turns it off', async ({
  page,
  playwright,
  unique,
}) => {
  const label = unique('Instinct');
  const medicine = unique('Samplemol 650');
  const { ready, url } = await makeLink(page, 'Farah Example (pharmacy)', label);
  await ready.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, label)).toContainText('Farah Example');
  await expect(rowOf(page, label)).toContainText('medicines and stock, new patients');
  await expect(rowOf(page, label)).toContainText('Never');
  await expect(rowOf(page, label)).toContainText('Working');
  await expectNoSidewaysScroll(page);

  const assistant = await playwright.request.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const hello = {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'e2e', version: '1' },
  };
  const greeting = await send(assistant, url, 'initialize', hello);
  expect(greeting.status()).toBe(200);
  expect((await greeting.json()).result.instructions).toContain(
    'You act for Farah Example.'
  );

  const manufactured = monthIn(-90);
  const expiry = monthIn(400);
  const { draft, summary } = await callTool(assistant, url, 'prepare', {
    supplier: 'Sample Distributors',
    changes: [
      {
        type: 'stock',
        newMedicine: { name: medicine, manufacturer: 'Example Pharma' },
        batchNo: 'SM-77',
        manufactured,
        expiry,
        packSize: 15,
        packMrp: '32.50',
        packs: 10,
      },
    ],
  });
  expect(summary).toContain('Nothing is saved yet.');
  await page.goto('/pharmacy/medicines');
  await expect(page.getByRole('heading', { level: 1, name: 'Medicines' })).toBeVisible();
  await expect(main(page).getByText('Paracetamol 500').first()).toBeVisible();
  await expect(main(page).getByText(medicine)).toHaveCount(0);

  await callTool(assistant, url, 'save', { draft });
  await page.reload();
  await main(page).getByRole('link', { name: medicine }).click();
  await expect(page.getByRole('heading', { level: 1, name: medicine })).toBeVisible();
  const batch = rowOf(page, 'SM-77');
  await expect(batch).toContainText(manufactured);
  await expect(batch).toContainText(expiry);
  await expect(batch).toContainText('₹32.50 for 15');
  await expect(batch).toContainText('150 tablets');
  await expect(batch).toContainText('Sample Distributors');

  await page.goto('/reports/audit');
  const saved = rowOf(page, `through the assistant link ${label}`);
  await expect(saved.first()).toContainText('Farah Example');
  await expect(
    main(page).getByText(`Made the assistant link ${label} for Farah Example`)
  ).toBeVisible();

  await page.goto('/settings/assistants');
  await expect(rowOf(page, label)).not.toContainText('Never');
  await turnOff(page, label, 'Farah Example');
  const refused = await send(assistant, url, 'initialize', hello);
  expect(refused.status()).toBe(404);
  expect(await refused.json()).toEqual({ error: 'not found' });
  await assistant.dispose();
});

test('the message with the link is shown once, and not lost by a slip', async ({
  page,
  unique,
}) => {
  const label = unique('Claude');
  await page.goto('/settings/assistants');
  await page.getByRole('button', { name: 'Add a link' }).click();
  const form = page.getByRole('dialog', { name: 'Add a link' });
  await form.getByRole('button', { name: 'Make the link' }).click();
  const name = form.getByLabel('Name of the assistant');
  await expect(name).toHaveAccessibleDescription(/Enter a name for the assistant\./);
  await expect(name).toBeFocused();
  await form.getByLabel('For').selectOption({ label: 'Omkar Example (owner)' });
  await expect(form.getByLabel('For')).toHaveAccessibleDescription(
    'Can add: medicines and stock, doctors and their timings, price lists, new patients.'
  );
  await expectAccessible(page);

  const { ready, message, url } = await makeLink(
    page,
    'Meera Example (front desk)',
    label
  );
  await page.mouse.click(5, 5);
  // Chrome lets a page refuse the first Escape only.
  for (let press = 0; press < 3; press++) await page.keyboard.press('Escape');
  await expect(ready).toContainText('It is shown only this once.');
  await expect(ready).toContainText('can add to the app as Meera Example.');
  await expectAccessible(page);

  const copy = ready.getByRole('button', { name: 'Copy message' });
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('Not allowed'));
  });
  await copy.click();
  await expect(ready.getByRole('status')).toHaveText(
    'This browser does not allow copying. Select the message and copy it.'
  );
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      document.body.dataset.copied = text;
    };
  });
  await copy.click();
  await expect(ready.getByRole('status')).toHaveText('Copied.');
  await expect(page.locator('body')).toHaveAttribute('data-copied', message);

  const token = url.split('/').at(-1)!;
  const kept = await page.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      history.state,
      location.href,
    ])
  );
  expect(kept).not.toContain(token);
  await ready.getByRole('button', { name: 'Done' }).click();
  await expect(ready).toBeHidden();
  await expect(rowOf(page, label)).toContainText('Working');
  await page.reload();
  await expect(rowOf(page, label)).toContainText('Working');
  expect(await page.content()).not.toContain(token);
  await turnOff(page, label, 'Meera Example');
});

test('the link of a person without access can be turned off, and stays off', async ({
  page,
  playwright,
  unique,
}) => {
  const person = unique('Tarun');
  const label = unique('Gemini');
  const dialog = page.getByRole('dialog');
  await page.goto('/settings/staff');
  await page.getByRole('button', { name: 'Add staff' }).click();
  await dialog.getByLabel('Full name').fill(person);
  await dialog.getByLabel('Username').fill(`t${person.slice(-6)}`);
  await dialog.getByText('Pharmacy: medicine sales').click();
  await dialog.getByRole('button', { name: 'Add staff' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, person)).toBeVisible();

  const { ready, url } = await makeLink(page, `${person} (pharmacy)`, label);
  await ready.getByRole('button', { name: 'Done' }).click();
  await expect(rowOf(page, label)).toBeVisible();
  const assistant = await playwright.request.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const status = async () => (await send(assistant, url, 'tools/list', {})).status();
  expect(await status()).toBe(200);

  await page.goto('/settings/staff');
  await page.getByRole('button', { name: person }).click();
  await dialog.getByRole('button', { name: 'Remove access' }).click();
  await page
    .getByRole('dialog', { name: `Remove access for ${person}?` })
    .getByRole('button', { name: 'Remove access' })
    .click();
  await expect(rowOf(page, person)).toContainText('No access');
  expect(await status()).toBe(404);

  await page.goto('/settings/assistants');
  await expect(rowOf(page, label)).toContainText('No access');
  await turnOff(page, label, person);

  await page.goto('/settings/staff');
  await page.getByRole('button', { name: person }).click();
  await dialog.getByRole('button', { name: 'Give access back' }).click();
  await expect(rowOf(page, person)).not.toContainText('No access');
  expect(await status()).toBe(404);
  await assistant.dispose();
});

test('nobody but the owner opens the assistant links', async ({ openAs }) => {
  const desk = await openAs('front_desk');
  await desk.goto('/settings/assistants');
  await expect(desk.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
});
