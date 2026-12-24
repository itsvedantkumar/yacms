import type { Page } from '@playwright/test';
import { formatINR } from '../../src/domain/money';
import { expect, main, test } from './fixtures';

/** On the sale screen: finds the medicine, enters the tablets, makes the bill. */
async function sell(page: Page, patientId: string, medicine: string, qty: string) {
  await page.goto(`/pharmacy/sale/new?patient=${patientId}`);
  const search = page.getByRole('combobox', { name: /^(Next medicine|Medicine)$/ });
  await search.fill(medicine);
  await page.getByRole('option', { name: medicine }).click();
  await page.getByLabel(`Quantity of ${medicine}`).fill(qty);
}

const billHeading = (page: Page, series: string) =>
  page.getByRole('heading', { name: `Bill ${series}/` });

test('one patient goes through every desk, and the statement adds up', async ({
  openAs,
  unique,
}) => {
  test.slow();
  const name = unique('Journey');
  const desk = await openAs('front_desk');
  const pharmacy = await openAs('pharmacy');
  const lab = await openAs('lab');

  // Front desk: register, then a visit with its fee.
  await desk.goto('/patients/new');
  await desk.getByLabel('Name', { exact: true }).fill(name);
  await desk.getByText('Male', { exact: true }).click();
  await desk.getByLabel('Age in years').fill('58');
  await desk.getByRole('button', { name: 'Register patient' }).click();
  await expect(desk.getByRole('heading', { level: 1, name })).toBeVisible();
  const patientPage = desk.url();
  const id = patientPage.split('/').pop()!;
  await main(desk).getByRole('link', { name: 'New visit' }).click();
  await expect(desk.getByRole('group', { name: 'Patient' })).toContainText(name);
  const doctors = desk.getByRole('combobox', { name: 'Doctor' });
  if (await doctors.isVisible()) {
    const option = doctors.locator('option', { hasText: 'Dr Test Two' });
    await doctors.selectOption(await option.getAttribute('value'));
  } else {
    await desk.getByRole('radio', { name: 'Dr Test Two' }).check();
  }
  await desk.getByRole('button', { name: 'Book and collect fee' }).click();
  await expect(desk.getByRole('heading', { name: 'Visit booked' })).toBeVisible();
  const opdBill = desk.getByRole('link', { name: /^OPD\// });
  const opdNo = await opdBill.innerText();
  const opdAddress = (await opdBill.getAttribute('href'))!;

  // Pharmacy and lab: paid at their counters.
  await sell(pharmacy, id, 'Paracetamol 500', '20');
  await pharmacy.getByRole('button', { name: 'Make bill for ₹200' }).click();
  await expect(billHeading(pharmacy, 'PH')).toBeVisible();
  await lab.goto(`/lab/bill/new?patient=${id}`);
  await lab.getByRole('checkbox', { name: 'Thyroid profile' }).check();
  await lab.getByRole('button', { name: 'Make bill for ₹550' }).click();
  await expect(billHeading(lab, 'LAB')).toBeVisible();

  // Front desk: a stay with a deposit and two days in a room.
  await desk.goto(patientPage);
  await desk.getByRole('link', { name: 'Admit' }).click();
  await desk.getByLabel('Doctor').selectOption({ label: 'Dr Test Two, Paediatrics' });
  await desk.getByRole('button', { name: 'Admit patient' }).click();
  await expect(desk.getByText('Admitted now', { exact: true })).toBeVisible();
  const stay = desk.url();
  const services = desk.getByLabel('Service');
  const room = services.locator('option').filter({ hasText: /^Room/ });
  await services.selectOption(await room.getAttribute('value'));
  await desk.getByLabel('Quantity').fill('2');
  await desk.getByLabel('Quantity').press('Enter');
  await expect(desk.getByText(/^Added: /)).toBeVisible();
  await desk.getByRole('button', { name: 'Take deposit' }).click();
  const deposit = desk.getByRole('dialog', { name: 'Take deposit' });
  await deposit.getByLabel('Amount received').fill('2000');
  await deposit.getByRole('button', { name: 'Save payment' }).click();
  await expect(deposit).toBeHidden();

  // Pharmacy: medicines for the ward go on the account.
  await sell(pharmacy, id, 'Paracetamol 500', '10');
  await expect(pharmacy.getByLabel('Put on IPD account')).toBeChecked();
  await pharmacy.getByRole('button', { name: /₹100/ }).click();
  await expect(billHeading(pharmacy, 'PH')).toBeVisible();
  await expect(pharmacy.getByText('On IPD account', { exact: true })).toBeVisible();

  // Front desk: 3,000 for the room and 100 for medicines, less the deposit.
  await desk.goto(`${stay}/discharge`);
  await expect(desk.getByLabel('Amount received')).toHaveValue('1100');
  await desk.getByRole('button', { name: 'Discharge and make final bill' }).click();
  await expect(billHeading(desk, 'IPD')).toBeVisible();
  await expect(desk.getByText('Paid', { exact: true }).first()).toBeVisible();

  await desk.goto(`/statement/${id}`);
  const paper = desk.getByRole('article');
  // The 100 on the account counts once: under pharmacy, not again under IPD.
  for (const line of ['OPD₹500', 'IPD₹3,000', 'Pharmacy₹300', 'Lab₹550']) {
    await expect(paper).toContainText(line);
  }
  await expect(paper).toContainText('All bills₹4,350');
  await expect(paper).toContainText('Total due₹0');

  // Owner: cancels the visit's bill and gives the money back.
  const owner = await openAs('owner');
  await owner.goto(opdAddress);
  await owner.getByRole('button', { name: 'Cancel bill' }).click();
  const cancel = owner.getByRole('dialog', { name: /^Cancel bill/ });
  await cancel.getByLabel('Reason').fill('Doctor was called away');
  await cancel.getByRole('button', { name: 'Cancel this bill' }).click();
  await expect(owner.getByText('Reason: Doctor was called away')).toBeVisible();

  await owner.goto('/');
  await owner.getByRole('link', { name: 'Collected today' }).click();
  const cancelled = owner.getByRole('table', { name: 'Bills cancelled on this day' });
  await expect(cancelled.getByRole('row', { name: opdNo })).toContainText('₹500');
  await expect(
    owner.getByText(/given back as refunds is already taken off/)
  ).toBeVisible();
  await owner.locator('summary', { hasText: 'All payments and refunds' }).click();
  const refund = owner
    .getByRole('table', { name: /^All payments/ })
    .getByRole('row')
    .filter({ hasText: opdNo })
    .filter({ hasText: formatINR(-500_00) });
  await expect(refund).toBeVisible();

  await desk.goto(`/statement/${id}`);
  await expect(paper).toContainText('All bills₹3,850');
  await expect(paper).toContainText('Total due₹0');
});
