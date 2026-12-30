import { randomUUID } from 'node:crypto';
import type {
  APIRequestContext,
  Locator,
  Page,
  PlaywrightWorkerArgs,
} from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import { expect, main, updateApp } from './fixtures';

/* An assistant link, as the owner makes it and as an assistant uses it. */

export const rowOf = (page: Page, text: string): Locator =>
  main(page).getByRole('row').filter({ hasText: text });

/** Ends with the message on screen, and returns it with the address in it. */
export async function makeLink(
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

/**
 * On the page of the links. Every test turns its own off when it is done with it: there can
 * be 20 working ones, and all tests share one clinic.
 */
export async function turnOff(page: Page, label: string, person: string) {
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

/** With the link and no login. `dispose` it at the end. */
export const newAssistant = ({ playwright }: Pick<PlaywrightWorkerArgs, 'playwright'>) =>
  playwright.request.newContext({ storageState: { cookies: [], origins: [] } });

export const send = (
  assistant: APIRequestContext,
  url: string,
  method: string,
  params: object
) =>
  assistant.post(url, {
    headers: { Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: randomUUID(), method, params },
  });

export async function callTool(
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
export function monthIn(days: number): string {
  const [year, month] = istDate(new Date(Date.now() + days * 86_400_000)).split('-');
  return `${month}/${year}`;
}
