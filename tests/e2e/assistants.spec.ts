import { istDate } from '../../src/domain/dates';
import {
  callTool,
  makeLink,
  monthIn,
  moreOf,
  newAssistant,
  refusedTool,
  rowOf,
  send,
  setMore,
  turnOff,
} from './assistant';
import { expectAccessible, expectOnScale } from './checks';
import { expect, expectNoSidewaysScroll, main, test } from './fixtures';

// Both browsers make links in one list, so each test looks only at its own.
test.use({ role: 'owner' });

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
  // An updated app loads its pages anew, which would close the question.
  await page.unrouteAll({ behavior: 'wait' });
  await page.goto('/settings/assistants');
  await turnOff(page, label, 'Farah Example');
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

  const assistant = await newAssistant({ playwright });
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
  await form
    .getByLabel('For', { exact: true })
    .selectOption({ label: 'Omkar Example (owner)' });
  await expect(form.getByLabel('For', { exact: true })).toHaveAccessibleDescription(
    'Can add: medicines and stock, doctors and their timings, price lists, new patients, prescription photos.'
  );
  const more = form.getByRole('checkbox', { name: /^Also answers questions/ });
  await expect(more).not.toBeChecked();
  await more.check();
  // What was ticked for one person does not count for the next.
  await form
    .getByLabel('For', { exact: true })
    .selectOption({ label: 'Lalit Example (lab)' });
  await expect(more).not.toBeChecked();
  await expect(form).not.toContainText('changes visits');
  await expect(form).toContainText("Also: the day's numbers, finding patients");
  await form
    .getByLabel('For', { exact: true })
    .selectOption({ label: 'Meera Example (front desk)' });
  await expect(form).toContainText('Also answers questions and changes visits');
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
  const assistant = await newAssistant({ playwright });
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

test('a link answers questions only while the owner allows it', async ({
  page,
  playwright,
  unique,
}) => {
  const label = unique('Perplexity');
  const person = 'Meera Example';
  const { ready, message, url } = await makeLink(page, `${person} (front desk)`, label);
  expect(message).not.toContain('answer my questions');
  await ready.getByRole('button', { name: 'Done' }).click();
  const tick = moreOf(page, label, person);
  await expect(tick).toBeEnabled();
  await expect(tick).not.toBeChecked();
  await expect(rowOf(page, label)).toContainText('new patients, prescription photos');
  await expect(rowOf(page, label)).not.toContainText('pending payments');

  const assistant = await newAssistant({ playwright });
  const told = async () => (await assistant.get(url)).text();
  expect(await told()).not.toContain('You can answer questions about');
  expect(await refusedTool(assistant, url, 'list_visits', {})).toBe('Unknown tool');

  // A slip on the keyboard changes nothing.
  await tick.press('Space');
  const question = page.getByRole('dialog', { name: `Let ${label} do more?` });
  await expect(question).toContainText('corrections of patient details');
  await expect(question).toContainText('turn off training on your chats');
  await expectAccessible(page);
  await expectOnScale(page);
  await expectNoSidewaysScroll(page);
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(tick).toBeFocused();
  await expect(tick).not.toBeChecked();
  expect(await told()).not.toContain('You can answer questions about');

  await setMore(page, label, person, true);
  await expect(rowOf(page, label)).toContainText('visits');
  await expect(rowOf(page, label)).toContainText('pending payments');
  expect(await told()).toContain('You can answer questions about');
  await page.reload();
  await expect(tick).toBeChecked();
  await expectNoSidewaysScroll(page);

  await setMore(page, label, person, false);
  await expect(rowOf(page, label)).not.toContainText('pending payments');
  expect(await told()).not.toContain('You can answer questions about');
  expect(await refusedTool(assistant, url, 'list_visits', {})).toBe('Unknown tool');

  await turnOff(page, label, person);
  await expect(tick).toHaveCount(0);
  await assistant.dispose();
});

test('an assistant finds a patient and books, and the desk sees who booked', async ({
  page,
  openAs,
  playwright,
  unique,
}) => {
  const [label, name] = [unique('ChatGPT'), unique('Booked')];
  const person = 'Meera Example';
  const { ready, url } = await makeLink(page, `${person} (front desk)`, label, {
    isExtended: true,
  });
  await ready.getByRole('button', { name: 'Done' }).click();
  const assistant = await newAssistant({ playwright });
  const call = (tool: string, input: object) => callTool(assistant, url, tool, input);

  const patient = { type: 'patient', name, sex: 'female', ageYears: 41 };
  const { draft } = await call('prepare', { changes: [patient] });
  await call('save', { draft });
  const found = await call('find_patients', { query: name });
  expect(found.patients).toMatchObject([{ name, upcoming: [], lastVisit: null }]);
  const [{ patientNo }] = found.patients;

  const { sittings } = await call('list_sittings', {});
  // The one with room for the tests of both browsers.
  const free = sittings.find(
    (sitting: { doctor: string; free: number; date: string }) =>
      sitting.doctor === 'Dr Test Two' && sitting.free > 0 && sitting.date > istDate()
  );
  const { sittingId, date } = free;
  const visit = { type: 'visit', patientNo, sittingId, date };
  const prepared = await call('prepare', { changes: [visit] });
  expect(prepared.summary).toContain(`${name} (${patientNo}): Dr Test Two`);
  expect(prepared.summary).toContain('new visit, ₹500 to collect at the desk');
  const saved = await call('save', { draft: prepared.draft });
  expect(saved.visits).toMatchObject([{ patientNo }]);

  const desk = await openAs('front_desk');
  await desk.goto(`/opd?date=${date}&doctor=${free.doctorId}`);
  const row = main(desk).getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('Booked or moved by an assistant');
  await expect(row).toContainText('₹500');
  await expect(row.getByRole('button', { name: /Collect/ })).toBeVisible();
  await expectNoSidewaysScroll(desk);

  // The owner stops it between the question and the yes.
  const { visitId } = saved.visits[0];
  const cancel = { type: 'cancel_visit', visitId, reason: 'Cannot come' };
  const late = await call('prepare', { changes: [cancel] });
  await setMore(page, label, person, false);
  expect(await refusedTool(assistant, url, 'save', { draft: late.draft })).toContain(
    'This link cannot do that yet: visits. The owner can allow it in Settings, Assistants.'
  );
  await page.goto('/reports/audit');
  await expect(main(page)).toContainText(`Booked an OPD visit of patient ${patientNo}`);

  await page.goto('/settings/assistants');
  await turnOff(page, label, person);
  await assistant.dispose();
});

test('a link that may answer questions from the start says so', async ({
  page,
  unique,
}) => {
  const label = unique('Mistral');
  const { ready, message } = await makeLink(page, 'Lalit Example (lab)', label, {
    isExtended: true,
  });
  expect(message).toContain('You can also answer my questions from it.');
  await expect(ready).toContainText(
    "can add to the app as Lalit Example and read patients' names in it."
  );
  await ready.getByRole('button', { name: 'Done' }).click();
  await expect(moreOf(page, label, 'Lalit Example')).toBeChecked();
  await expect(rowOf(page, label)).toContainText('finding patients');
  await turnOff(page, label, 'Lalit Example');
});

test('nobody but the owner opens the assistant links', async ({ openAs }) => {
  const desk = await openAs('front_desk');
  await desk.goto('/settings/assistants');
  await expect(desk.getByRole('heading', { name: 'Not allowed' })).toBeVisible();
});
