import type { Page } from '@playwright/test';
import { cardOf, expect, expectNoSidewaysScroll, main, test } from './fixtures';
import { openPath, searchFor } from './screens';

test.use({ role: 'front_desk' });

/** A phone number no other test uses. */
const randomPhone = () => `9${String(Math.random()).slice(2, 11).padEnd(9, '0')}`;

type Typed = { name: string; phone?: string; years?: string };

/** The focus comes with the scripts: what is typed before them is lost. */
async function openForm(page: Page) {
  await page.goto('/patients/new');
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
}

async function fill(page: Page, { name, phone = '', years = '34' }: Typed) {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByText('Female', { exact: true }).click();
  await page.getByLabel('Age in years').fill(years);
  await page.getByLabel('Phone number').fill(phone);
}

/** Ends on the new patient's page and gives the patient ID. */
async function register(page: Page, typed: Typed): Promise<string> {
  await openForm(page);
  await fill(page, typed);
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByRole('heading', { level: 1, name: typed.name })).toBeVisible();
  return (await page.getByText(/^[A-Z]+-\d{6}, /).innerText()).split(',')[0]!;
}

/** All that match, as Enter in the search shows them (`search.spec.ts`). */
const search = searchFor;

test('registering by keyboard gives a patient ID and the next jobs', async ({
  page,
  unique,
}) => {
  const name = unique('Asha');
  await openForm(page);
  await fill(page, { name });
  await page.getByLabel('Age in years').press('Enter');

  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText(/^[A-Z]+-\d{6}, 34 y, Female$/)).toBeVisible();
  await expect(page.getByText('No visits or bills yet')).toBeVisible();
  const id = page.url().split('/').pop();
  const hrefOf = (label: string) =>
    main(page).getByRole('link', { name: label, exact: true });
  await expect(hrefOf('New visit')).toHaveAttribute('href', `/opd/new?patient=${id}`);
  await expect(hrefOf('Admit')).toHaveAttribute('href', `/ipd/new?patient=${id}`);
  await expect(hrefOf('Statement')).toHaveAttribute('href', `/statement/${id}`);
  await expect(hrefOf('New sale')).toBeHidden();
  await expectNoSidewaysScroll(page);
});

test('a missing name is shown at the field and nothing is saved', async ({ page }) => {
  const phone = randomPhone();
  await openForm(page);
  await fill(page, { name: ' ', phone });
  await page.getByRole('button', { name: 'Register patient' }).click();
  const name = page.getByLabel('Name', { exact: true });
  await expect(name).toHaveAccessibleDescription("Enter the patient's name.");
  await expect(name).toBeFocused();
  await expect(page.getByLabel('Phone number')).toHaveValue(phone);

  await search(page, phone);
  await expect(page.getByText(`No patient found for “${phone}”`)).toBeVisible();
});

test('a phone number on file offers the patient who has it', async ({ page, unique }) => {
  const phone = randomPhone();
  const first = unique('Sunita');
  await register(page, { name: first, phone });

  await openForm(page);
  await fill(page, { name: unique('Sunita again'), phone });
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByText('Already registered? Pick one')).toBeVisible();
  await page.getByRole('button', { name: first }).click();
  await expect(page.getByRole('heading', { level: 1, name: first })).toBeVisible();
});

test('the same name, sex and age asks too, also with a phone number nobody has', async ({
  page,
  unique,
}) => {
  const name = unique('Usha');
  const patientId = await register(page, { name });

  await openForm(page);
  await fill(page, { name: name.toUpperCase(), phone: randomPhone(), years: '35' });
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByText('Already registered? Pick one')).toBeVisible();
  await expect(page.getByRole('button', { name: patientId })).toBeFocused();
  await expectNoSidewaysScroll(page);
  // What was typed is still there.
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page.getByLabel('Age in years')).toHaveValue('35');
  await page.getByRole('button', { name: 'Register patient' }).click();
  await page.getByRole('button', { name: 'No, register as new' }).click();
  await expect(page.getByText(/^[A-Z]+-\d{6}, 35 y, Female$/)).toBeVisible();
  await expect(page.getByText(patientId)).toHaveCount(0);
});

test('a patient is found by phone, by ID and by part of the name', async ({
  page,
  unique,
}) => {
  const phone = randomPhone();
  const name = unique('Zarina');
  const patientId = await register(page, { name, phone });
  const partOfName = name.slice(-12);
  for (const text of [phone, patientId, partOfName]) {
    await search(page, text);
    await expect(page.getByLabel('Find a patient')).toHaveValue(text);
    await expect(page.getByRole('link', { name })).toBeVisible();
  }
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name }).click();
  await expect(page.getByText(phone, { exact: true })).toBeVisible();
});

test('what is typed in the search is in no address', async ({ page, unique }) => {
  const name = unique('Private');
  const addresses: string[] = [];
  page.on('request', (request) => addresses.push(request.url()));
  await page.goto('/');
  await page.getByLabel('Find a patient').fill(name);
  const line = page.getByRole('option', { name: `Register “${name}”` });
  await expect(line).toBeVisible();
  // What Next.js fetches ahead for a link, it asks for soon after the link is seen.
  await page.getByLabel('Find a patient').press('ArrowDown');
  await line.hover();
  await page.waitForTimeout(1000);

  await line.click();
  const field = page.getByLabel('Name', { exact: true });
  await expect(field).toHaveValue(name);
  await search(page, name);
  await main(page).getByRole('link', { name: 'Register new patient' }).click();
  await expect(field).toHaveValue(name);
  await page.goBack();
  const none = page.getByText(`No patient found for “${name}”`);
  await expect(none).toBeVisible();
  await page.reload();
  await expect(none).toBeVisible();
  // Still there, to correct a typo.
  await expect(page.getByLabel('Find a patient')).toHaveValue(name);
  expect(addresses.filter((address) => address.includes('Private'))).toEqual([]);
});

test('someone who is not found is registered with the name searched for', async ({
  page,
  unique,
}) => {
  const name = unique('Nobody');
  await search(page, name);
  await expect(page.getByText(`No patient found for “${name}”`)).toBeVisible();
  await page.getByRole('link', { name: 'Register new patient' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
  await expect(page.getByRole('radio', { name: 'Male', exact: true })).toBeFocused();
});

test('a form for the next person has nothing of the patient before', async ({
  page,
  unique,
}) => {
  const searched = unique('Searched');
  const name = page.getByLabel('Name', { exact: true });
  await search(page, searched);
  await main(page).getByRole('link', { name: 'Register new patient' }).click();
  await expect(name).toHaveValue(searched);
  await expect(page.getByRole('radio', { name: 'Male', exact: true })).toBeFocused();
  await fill(page, { name: searched, phone: randomPhone() });
  await goInApp(page, '/patients/new');
  await expect(name).toHaveValue('');
  await expect(name).toBeFocused();
  await expect(page.getByLabel('Age in years')).toHaveValue('');
  await expect(page.getByLabel('Phone number')).toHaveValue('');
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
});

/** As a link, or Back past a few pages, would do it: without loading the page again. */
async function goInApp(page: Page, path: string) {
  await page.evaluate((to) => {
    // Next.js puts it there for tools, without a type.
    const { next } = window as unknown as { next: { router: { push: typeof open } } };
    next.router.push(to);
  }, path);
}

test('a form that starts with someone from the address starts again for another', async ({
  openAs,
}) => {
  test.slow();
  const page = await openAs('owner');
  const idOf = async (list: string, name: string) => {
    await page.goto(list);
    const link = main(page).getByRole('link', { name }).first();
    return (await link.getAttribute('href'))!.split('/').pop()!;
  };
  const patientId = async (phone: string, name: string) =>
    idOf(await searchFor(page, phone), name);
  const [asha, ravi] = [
    { name: 'Asha Example', id: await patientId('9800000001', 'Asha Example') },
    { name: 'Ravi Sample', id: await patientId('9800000002', 'Ravi Sample') },
  ];
  const chosen = page.getByRole('group', { name: 'Patient' });
  for (const path of [
    '/opd/new',
    '/opd/bill/new',
    '/ipd/new',
    '/pharmacy/sale/new',
    '/lab/bill/new',
  ]) {
    await page.goto(`${path}?patient=${asha.id}`);
    await expect(chosen).toContainText(asha.name);
    await goInApp(page, `${path}?patient=${ravi.id}`);
    await expect(chosen).toContainText(ravi.name);
    await expect(main(page)).not.toContainText(asha.name);
  }

  const [first, second] = ['Paracetamol 500', 'Cough syrup'];
  const stockIn = async (name: string) =>
    `/pharmacy/stock-in?medicine=${await idOf('/pharmacy/medicines', name)}`;
  const [one, two] = [await stockIn(first), await stockIn(second)];
  await page.goto(one);
  await expect(page.getByRole('group', { name: first })).toBeVisible();
  await goInApp(page, two);
  await expect(page.getByRole('group', { name: second })).toBeVisible();
  await expect(page.getByRole('group', { name: first })).toHaveCount(0);
});

test('only the age of a small child is asked in months', async ({ page, unique }) => {
  await openForm(page);
  const months = page.getByLabel('Months');
  await fill(page, { name: unique('Baby'), years: '34' });
  await expect(months).toBeHidden();
  await page.getByLabel('Age in years').fill('0');
  await page.getByLabel('Age in years').press('Tab');
  await expect(months).toBeFocused();
  await months.fill('7');
  await months.press('Enter');
  await expect(page.getByText(/^[A-Z]+-\d{6}, 7 m, Female$/)).toBeVisible();
});

test('someone else with a name that is found can still be registered', async ({
  page,
  unique,
}) => {
  const name = unique('Namesake');
  await register(page, { name });
  await search(page, name);
  await expect(main(page).getByRole('link', { name })).toBeVisible();
  await main(page).getByRole('link', { name: 'Register new patient' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
});

test('home leads to the list of a doctor; the money of the clinic is for the owner', async ({
  page,
  openAs,
}) => {
  await page.goto('/');
  const doctors = cardOf(page, 'Doctors today');
  await expect(doctors).toBeVisible();
  await expect(cardOf(page, 'Money collected')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await doctors.getByRole('link', { name: 'Dr Test Two' }).click();
  await expect(page.getByRole('heading', { name: 'OPD', level: 1 })).toBeVisible();
  const sittings = main(page).getByRole('region', { name: /^Dr Test Two, / });
  await expect(sittings.first()).toBeVisible();

  const owner = await openAs('owner');
  await owner.goto('/');
  await expect(cardOf(owner, 'Money collected')).toContainText('Last 14 days');
  await expect(cardOf(owner, 'Where today’s money came from')).toContainText('Pharmacy');
  await expectNoSidewaysScroll(owner);
});

test('without a search the newest patients are listed', async ({ page, unique }) => {
  const name = unique('Newest');
  await register(page, { name });
  await page.goto('/patients');
  await expect(main(page).getByText('Recently registered')).toBeVisible();
  await expect(page.getByRole('link', { name })).toBeVisible();
});

test('details can be corrected', async ({ page, unique }) => {
  await register(page, { name: unique('Wrong') });
  await page.getByRole('link', { name: 'Edit details' }).click();
  await expect(page.getByLabel('Age in years')).toHaveValue('34');
  const phone = page.getByLabel('Phone number');
  await phone.fill('12345');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(phone).toHaveAccessibleDescription(/10-digit mobile number/);
  await phone.fill('9812345678');
  await page.getByLabel('Address').fill('4 Lake Road');
  const name = unique('Right');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText(/, 34 y, Female$/)).toBeVisible();
  await expect(page.getByText('4 Lake Road')).toBeVisible();
  await expect(page.getByText('9812345678')).toBeVisible();
});

test('pharmacy and lab see their own bills and their own job', async ({
  page,
  openAs,
  seeded,
}) => {
  const patientOf = async (billId: number) => {
    await page.goto(`/bills/${billId}`);
    const link = page.getByRole('main').locator('a[href^="/patients/"]');
    return (await link.getAttribute('href'))!;
  };
  const address = await patientOf(seeded.paid);
  await page.goto(address);
  await expect(page.getByRole('link', { name: /^OPD\// }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /^PH\// })).toBeVisible();

  const pharmacy = await openAs('pharmacy');
  await pharmacy.goto(address);
  await expect(pharmacy.getByRole('link', { name: /^PH\// })).toBeVisible();
  await expect(pharmacy.getByRole('link', { name: /^OPD\// })).toHaveCount(0);
  await expect(pharmacy.getByRole('heading', { name: 'Visits' })).toHaveCount(0);
  await expect(pharmacy.getByText('On pharmacy bills only.')).toBeVisible();
  const patientId = address.split('/').pop();
  await expect(main(pharmacy).getByRole('link', { name: 'New sale' })).toHaveAttribute(
    'href',
    `/pharmacy/sale/new?patient=${patientId}`
  );
  for (const label of ['New visit', 'Admit', 'Statement', 'Edit details']) {
    await expect(pharmacy.getByRole('link', { name: label })).toHaveCount(0);
  }

  const lab = await openAs('lab');
  await lab.goto(await patientOf(seeded.onIpdAccount));
  await expect(lab.getByText('Admitted now').first()).toBeVisible();
  await expect(lab.getByText('On IPD account')).toBeVisible();
  await expect(main(lab).getByRole('link', { name: 'New lab bill' })).toBeVisible();
  await expect(lab.getByRole('link', { name: 'New sale' })).toHaveCount(0);
});

test('what is left of a bill is collected on the page of the patient', async ({
  page,
  unique,
}) => {
  const name = unique('Owing');
  await page.goto('/opd/bill/new');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const form = page.getByRole('dialog', { name: 'Register new patient' });
  await fill(page, { name });
  await form.getByRole('button', { name: 'Register patient' }).click();
  await expect(form).toBeHidden();
  await page.getByRole('checkbox', { name: 'ECG' }).check();
  await page.getByLabel('Amount received').fill('100');
  await page.getByRole('button', { name: 'Make bill' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Bill OPD/ })).toBeVisible();
  await main(page).getByRole('link', { name }).click();

  const money = main(page).getByRole('region', { name: 'Money' });
  await expect(money).toContainText('Not collected');
  // On a phone too it comes before all that happened earlier.
  const heading = main(page).getByRole('heading', { name: 'Prescriptions' });
  const [first, next] = [await money.boundingBox(), await heading.boundingBox()];
  expect(first!.y).toBeLessThan(next!.y);

  await money.getByRole('button', { name: 'Collect ₹200' }).click();
  const dialog = page.getByRole('dialog', { name: `Collect from ${name}` });
  await dialog.getByRole('button', { name: 'Collect ₹200' }).click();
  await expect(page.locator('[data-toast]')).toContainText(
    `₹200 collected from ${name}, Cash.`
  );
  await expect(money).toContainText('All paid');
  await expect(money.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: /^OPD\// })).toContainText('Paid');
  await expectNoSidewaysScroll(page);
});

test('a bill with a balance is pending, and opens to be paid', async ({
  page,
  openAs,
  seeded,
}) => {
  await openPath(page, `/bills/${seeded.partPaid}`);
  const billNo = (await page.getByRole('heading', { level: 1 }).innerText()).slice(5);
  await page.goto('/dues');
  const row = page.getByRole('row').filter({ hasText: billNo });
  await expect(row).toContainText('₹600');
  await expect(row).toContainText('9811111111');
  await expectNoSidewaysScroll(page);
  await row.getByRole('link').click();
  const pane = page.getByRole('region', { name: `Bill ${billNo}` });
  await pane.getByRole('button', { name: 'Collect ₹600' }).click();
  await expect(page.getByRole('dialog', { name: /^Collect from / })).toBeVisible();

  const pharmacy = await openAs('pharmacy');
  await pharmacy.goto('/dues');
  await expect(pharmacy).toHaveURL(/\/not-allowed/);
});
