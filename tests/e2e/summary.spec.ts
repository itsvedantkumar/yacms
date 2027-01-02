import type { Page } from '@playwright/test';
import { formatDay } from '../../src/components/format';
import { istDate } from '../../src/domain/dates';
import { expectAccessible } from './checks';
import { cardOf, expect, main, test, USERS } from './fixtures';
import { expectGoodScreen } from './shoot';

const PASSWORD = USERS.doctor.password;
const today = istDate();
const TYPE = 'LAMA - Leave Against Medical Advice';

/** Admits someone new under the doctor who can sign in, and ends on the stay. */
async function admit(page: Page, name: string): Promise<string> {
  await page.goto('/ipd/new');
  await page.getByRole('button', { name: 'Register new patient' }).click();
  const dialog = page.getByRole('dialog', { name: 'Register new patient' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByText('Female', { exact: true }).click();
  await dialog.getByLabel('Age in years').fill('61');
  await dialog.getByRole('button', { name: 'Register patient' }).click();
  await expect(dialog).toBeHidden();
  await page
    .getByLabel('Doctor')
    .selectOption({ label: 'Dr Test One, General Medicine' });
  await page.getByRole('button', { name: 'Admit patient' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return new URL(page.url()).pathname;
}

const saveButton = (page: Page) => page.getByRole('button', { name: 'Save draft' });
const signButton = (page: Page) =>
  main(page).getByRole('button', { name: 'Sign summary', exact: true });
const printButton = (page: Page) => page.getByRole('button', { name: 'Print' });
const paper = (page: Page) => page.locator('[data-paper]');
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Sign this summary' });

async function fillIn(page: Page, diagnosis: string, type: string | null = TYPE) {
  await page.getByLabel('Date of discharge').fill(today);
  await page.getByLabel('Diagnosis').fill(diagnosis);
  await page.getByLabel('Treatment given').fill('IV fluids\nPlatelets watched');
  await page.getByLabel('Follow-up').fill('After 5 days');
  if (type) await page.getByLabel('Discharge type').selectOption({ label: type });
}
async function saveDraft(page: Page) {
  await saveButton(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
}
/** Through the dialog, up to the paper. */
async function sign(page: Page) {
  await signButton(page).click();
  await dialogOf(page).getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await dialogOf(page).getByRole('button', { name: 'Sign summary' }).click();
  // Checking a password takes a while on purpose.
  await expect(printButton(page)).toBeVisible({ timeout: 30_000 });
}

test('the desk writes, the doctor signs, and then it is a paper', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const desk = await openAs('front_desk');
  const name = unique('Summary');
  const stay = await admit(desk, name);
  await expect(main(desk).getByText('Not started', { exact: true })).toBeVisible();
  await main(desk).getByRole('link', { name: 'Write summary' }).click();

  await expect(desk.getByLabel('Discharge type').locator('option')).toHaveText([
    'Choose',
    'Routine discharge',
    'LAMA - Leave Against Medical Advice',
    'DOPR - Discharge on Patient Request',
    'Referred to higher centre',
  ]);
  await desk.getByLabel('BP (mmHg)').fill('120/80');
  await fillIn(desk, 'Dengue fever');
  await desk.getByRole('button', { name: 'Add a medicine' }).click();
  const first = desk.getByRole('group', { name: 'Medicine 1' });
  await expect(first.getByLabel('Medicine', { exact: true })).toBeFocused();
  await first.getByLabel('Dose').fill('1 tablet');
  // Beside the title, for the desk as for the doctor.
  const nameInTitle = (page: Page) =>
    page.locator('[data-shell=title]').getByText(name, { exact: true });
  await expect(nameInTitle(desk)).toBeVisible();
  await saveButton(desk).click();
  // Not dropped in silence.
  await expect(first.getByText('Enter the name of this medicine.')).toBeVisible();
  await expect(first.getByLabel('Medicine', { exact: true })).toBeFocused();
  await expect(desk.getByLabel('Diagnosis')).toHaveValue('Dengue fever');
  await first.getByLabel('Medicine', { exact: true }).fill('Paracetamol 650');
  await saveDraft(desk);
  await expect(
    desk.getByText('It can be printed after Dr Test One has signed.')
  ).toBeVisible();
  await expect(signButton(desk)).toHaveCount(0);
  await expect(printButton(desk)).toHaveCount(0);
  await expectGoodScreen(desk, 'summary-desk');

  await desk.goto(stay);
  await expect(main(desk).getByText('Draft', { exact: true })).toBeVisible();
  await desk.goto('/ipd');
  await expect(main(desk).getByRole('row', { name })).toContainText('Draft');

  // From here on without a mouse.
  const doctor = await openAs('doctor');
  await doctor.goto('/');
  await cardOf(doctor, 'To sign').getByRole('link', { name }).press('Enter');
  await doctor.getByLabel('For how long').focus();
  await doctor.keyboard.type('5 days');
  await doctor.keyboard.press('Tab');
  await doctor.keyboard.type('Night');
  await signButton(doctor).press('Enter');
  const dialog = dialogOf(doctor);
  const password = dialog.getByLabel('Your password', { exact: true });
  await expect(password).toBeFocused();
  await expect(dialog).toContainText(name);
  await expect(dialog).toContainText(
    'Signing as Dr Test One, MBBS, MD. After signing it can be printed. A correction makes a new version that must be signed again.'
  );
  await expectAccessible(doctor);
  await doctor.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(signButton(doctor)).toBeFocused();
  await doctor.keyboard.press('Enter');
  await doctor.keyboard.type('not the password');
  await doctor.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('The password is wrong.', {
    timeout: 30_000,
  });
  await expect(password).toBeFocused();
  await expect(printButton(doctor)).toHaveCount(0);
  await password.press('ControlOrMeta+a');
  await doctor.keyboard.type(PASSWORD);
  await doctor.keyboard.press('Enter');
  await expect(printButton(doctor)).toBeVisible({ timeout: 30_000 });
  await expect(main(doctor)).toBeFocused();
  // At the top, where the next step is.
  await expect(printButton(doctor)).toBeInViewport({ ratio: 1 });
  await expect(nameInTitle(doctor)).toBeVisible();
  for (const text of [
    name,
    'BP (mmHg)',
    'Dengue fever',
    'Platelets watched',
    'After 5 days',
    `Discharged on${formatDay(today)}Discharge type${TYPE}`,
    'Signed by Dr Test One, MBBS, MD',
    'Reg. no. MMC 12345',
  ]) {
    await expect(paper(doctor)).toContainText(text);
  }
  await expect(paper(doctor).getByRole('row', { name: /Paracetamol 650/ })).toContainText(
    '1 tabletNight5 days'
  );
  await expectGoodScreen(doctor, 'summary-paper');

  // The page of the desk was open all the while.
  await desk.goto(stay);
  await expect(main(desk).getByText('Signed', { exact: true })).toBeVisible();
  await expect(main(desk).getByText(/^Dr Test One, \d+ \w{3} \d{4}/)).toBeVisible();
  await main(desk).getByRole('link', { name: 'Open summary' }).click();
  await expect(printButton(desk)).toBeVisible();
  await expect(desk.getByRole('button', { name: 'Correct summary' })).toHaveCount(0);
  await expect(desk.getByLabel('Diagnosis')).toHaveCount(0);
});

test('a signed summary is corrected in a new version, which has to be signed', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const desk = await openAs('front_desk');
  const stay = await admit(desk, unique('Corrected'));
  const doctor = await openAs('doctor');
  await doctor.goto(`${stay}/summary`);
  // What is missing is marked before anyone is asked for a password.
  await signButton(doctor).click();
  await expect(doctor.getByText('Write the diagnosis.')).toBeVisible();
  const typeMissing = doctor.getByText('Choose the discharge type.');
  await expect(typeMissing).toBeVisible();
  await expect(doctor.getByLabel('Date of discharge')).toBeFocused();
  await expect(dialogOf(doctor)).toHaveCount(0);
  await fillIn(doctor, 'Fever', null);
  await signButton(doctor).click();
  await expect(typeMissing).toBeVisible();
  await expect(doctor.getByText('Write the diagnosis.')).toHaveCount(0);
  const type = doctor.getByLabel('Discharge type');
  await expect(type).toBeFocused();
  await expect(dialogOf(doctor)).toHaveCount(0);
  await expectGoodScreen(doctor, 'summary-type-missing');
  await type.selectOption({ label: 'Referred to higher centre' });
  await signButton(doctor).click();
  await expect(dialogOf(doctor)).toContainText(
    'No medicines to take home are written down.'
  );
  await dialogOf(doctor).getByRole('button', { name: 'Go back' }).click();
  await sign(doctor);

  // An owner who signs for nobody may open it again too, but not sign.
  const owner = await openAs('owner');
  await owner.goto(`${stay}/summary`);
  await owner.getByRole('button', { name: 'Correct summary' }).click();
  const question = owner.getByRole('dialog', { name: 'Correct this summary?' });
  await expect(question).toContainText('The signed summary is kept.');
  await question.getByRole('button', { name: 'Correct summary' }).click();
  await expect(owner.getByLabel('Diagnosis')).toHaveValue('Fever');
  await expect(owner.getByLabel('Discharge type')).toHaveValue('referred');
  await expect(printButton(owner)).toHaveCount(0);
  await expect(signButton(owner)).toHaveCount(0);
  await owner.getByLabel('Diagnosis').fill('Dengue fever');
  await saveDraft(owner);
  await owner.getByRole('link', { name: 'Version 1' }).click();
  await expect(paper(owner)).toContainText('Replaced by a corrected version');
  await expectGoodScreen(owner, 'summary-replaced');
  await expect(printButton(owner)).toHaveCount(0);

  await doctor.reload();
  await expect(doctor.getByLabel('Diagnosis')).toHaveValue('Dengue fever');
  await sign(doctor);
  await expect(paper(doctor)).toContainText('Dengue fever');
  await expect(paper(doctor)).not.toContainText('Corrected summary');
  await expect(paper(doctor)).toContainText('Discharge typeReferred to higher centre');
  await main(doctor).getByRole('link', { name: 'Version 1' }).click();
  await expect(paper(doctor)).toContainText('Replaced by a corrected version');
  await expect(paper(doctor)).not.toContainText('Dengue');
  // The one in use comes first, but a replaced one can still be printed.
  const open = main(doctor).getByRole('link', { name: 'Open version 2' });
  await expect(open).toHaveAttribute('data-button', 'primary');
  await expect(printButton(doctor)).toHaveAttribute('data-button', 'secondary');
  await open.click();
  await expect(paper(doctor)).toContainText('Dengue fever');
  await expect(printButton(doctor)).toHaveAttribute('data-button', 'primary');
});

test('what was typed stays when someone else was faster or the line is down', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const desk = await openAs('front_desk');
  const stay = await admit(desk, unique('Two At Once'));
  const doctor = await openAs('doctor');
  await desk.goto(`${stay}/summary`);
  await doctor.goto(`${stay}/summary`);
  await fillIn(doctor, 'From the doctor');
  await fillIn(desk, 'From the desk');
  await saveDraft(desk);

  const changed = 'Someone else changed this summary. Reload the page to see it.';
  await saveButton(doctor).click();
  await expect(main(doctor).getByText(changed)).toBeVisible();
  await expect(doctor.getByLabel('Diagnosis')).toHaveValue('From the doctor');
  await signButton(doctor).click();
  await dialogOf(doctor).getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await dialogOf(doctor).getByRole('button', { name: 'Sign summary' }).click();
  await expect(dialogOf(doctor).getByText(changed)).toBeVisible({ timeout: 30_000 });
  await dialogOf(doctor).getByRole('button', { name: 'Go back' }).click();
  await expect(doctor.getByLabel('Diagnosis')).toHaveValue('From the doctor');

  await doctor.reload();
  await expect(doctor.getByLabel('Diagnosis')).toHaveValue('From the desk');
  await doctor.getByLabel('Diagnosis').fill('Typed without a line');
  const noAnswer = /^The server did not answer/;
  await doctor.context().setOffline(true);
  await saveButton(doctor).click();
  await expect(main(doctor).getByText(noAnswer)).toBeVisible();
  await signButton(doctor).click();
  await dialogOf(doctor).getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await dialogOf(doctor).getByRole('button', { name: 'Sign summary' }).click();
  await expect(dialogOf(doctor).getByText(noAnswer)).toBeVisible();
  await doctor.context().setOffline(false);
  await dialogOf(doctor).getByRole('button', { name: 'Sign summary' }).click();
  await expect(paper(doctor)).toContainText('Typed without a line', { timeout: 30_000 });
});

test('a doctor gets to no other patient, no bill and no list', async ({
  openAs,
  seeded,
}) => {
  const doctor = await openAs('doctor');
  // A stay under the other doctor, and one that does not exist.
  for (const id of [seeded.roundStay, 2_000_000]) {
    for (const query of ['', '?version=1']) {
      await doctor.goto(`/ipd/${id}/summary${query}`);
      await expect(
        doctor.getByRole('main').getByText('IPD stay not found', { exact: true })
      ).toBeVisible();
    }
  }
  for (const path of [
    ...['/patients', '/ipd', `/ipd/${seeded.draftStay}`, '/opd', '/dues'],
    ...[`/bills/${seeded.refundDue}`, `/bills/${seeded.partPaid}/print`],
  ]) {
    await doctor.goto(path);
    await expect(doctor, path).toHaveURL(/\/not-allowed$/);
  }
  for (const role of ['pharmacy', 'lab'] as const) {
    const page = await openAs(role);
    await page.goto(`/ipd/${seeded.signedStay}/summary`);
    await expect(page, role).toHaveURL(/\/not-allowed$/);
  }
});
