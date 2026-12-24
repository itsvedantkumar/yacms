import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import type { Clinic, Desk } from './live-product-kit';

/** Words of the app that are likely to change. Everything else is used where it stands. */
export const WORDS = {
  ipdTitle: 'IPD',
  /** The table on that screen, by its caption. */
  ipdTable: 'Admitted patients',
  pharmacyTitle: 'Pharmacy',
  doctorsReport: "Doctors' share",
  /** The button on a payment, by its full name, and the window it opens. */
  changeMode: /^Change mode of/,
  changeModeWindow: 'Change mode',
  /** The button on a batch, by its full name, and the window it opens. */
  correctStock: /^(Correct stock|Take out) of batch/,
  correctStockWindow: /^Correct stock of batch/,
  /** The link on a medicine, and the screen it leads to. */
  addStockLink: 'Add stock',
  stockInTitle: 'Add stock',
  /** On a sale and a delivery: the first medicine, and every one after it. */
  medicineBox: /^(Medicine|Next medicine)$/,
  removeDoctor: 'Remove doctor',
  /** Beside the name of a doctor who was removed. */
  doctorRemoved: 'Removed',
  /** In the form of a price. */
  removePrice: 'Remove',
  /** The second is the title of a public demo, which needs no password. */
  signInTitle: /^(Sign in|Try the demo as)$/,
};

/** Names of the records that a journey makes start with this, and nobody else's do. */
export const SMOKE = /\bSmoke\b/;

const DAY_MS = 86_400_000;
export const inDays = (days: number) => istDate(new Date(Date.now() + days * DAY_MS));

/** `₹1,250`, or `₹1,250.50` when there are paise; below zero as `formatINR` writes it. */
export function inr(rupees: number): string {
  const digits = Number.isInteger(rupees) ? 0 : 2;
  const amount = Math.abs(rupees).toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${rupees < 0 ? '\u2212\u2060' : ''}₹${amount}`;
}

/** The first amount in a text, below zero with a minus before it. */
export function rupeesIn(text: string): number {
  const [, minus, digits] = /(\u2212\u2060)?₹([\d,.]*\d)/.exec(text) ?? [];
  if (!digits) throw new Error(`No amount in “${text}”`);
  return Number(digits.replaceAll(',', '')) * (minus ? -1 : 1);
}

/** Without what adding up fractions leaves behind. */
export const sum = (amounts: number[]) =>
  Math.round(amounts.reduce((total, amount) => total + amount, 0) * 100) / 100;

// ---------------------------------------------------------------- patients

export type Person = { name: string; phone: string; years: string };
export type Patient = Person & { id: string; uhid: string };

/** With a phone number that no other record has, and that is never called. */
export function newPerson(clinic: Clinic, firstName: string, years = '34'): Person {
  const digits = Array.from({ length: 7 }, () => Math.floor(Math.random() * 10));
  return { name: clinic.name(firstName), phone: `900${digits.join('')}`, years };
}

export async function fillPerson(form: Page | Locator, person: Person): Promise<void> {
  await form.getByLabel('Name', { exact: true }).fill(person.name);
  await form.getByRole('radio', { name: 'Female' }).check();
  await form.getByLabel('Age in years').fill(person.years);
  await form.getByLabel('Phone number').fill(person.phone);
}

/** Read from the patient's page, which is open. */
export async function patientOnScreen(desk: Desk, person: Person): Promise<Patient> {
  const facts = desk.main.getByText(/^[A-Z]+-\d+, /).first();
  const uhid = (await facts.innerText()).split(',')[0]!;
  return { ...person, id: idIn(desk.page.url()), uhid };
}

/** The number at the end of an address. */
export function idIn(address: string): string {
  const { pathname } = new URL(address, 'http://clinic');
  const id = pathname.split('/').findLast((part) => /^\d+$/.test(part));
  if (!id) throw new Error(`No number in ${pathname}`);
  return id;
}

export async function register(desk: Desk, person: Person): Promise<Patient> {
  await desk.header('Register', 'Register patient');
  await fillPerson(desk.page, person);
  await desk.button('Register patient').click();
  await desk.arrive(person.name);
  return patientOnScreen(desk, person);
}

/** Without leaving the form of a visit, sale or bill, as at the counter. */
export async function registerInForm(desk: Desk, person: Person): Promise<void> {
  await desk.button('Register new patient').click();
  const dialog = desk.dialog('Register new patient');
  await fillPerson(dialog, person);
  await dialog.getByRole('button', { name: 'Register patient' }).click();
  await expect(dialog).toBeHidden();
  await expect(desk.page.getByRole('group', { name: 'Patient' })).toContainText(
    person.name
  );
}

export async function pickPatient(desk: Desk, { name }: Person): Promise<void> {
  await desk.page.getByRole('combobox', { name: 'Patient' }).fill(name);
  await desk.page.getByRole('option', { name }).click();
  await expect(desk.page.getByRole('group', { name: 'Patient' })).toContainText(name);
}

/** With the search at the top of every screen. */
export async function search(desk: Desk, text: string): Promise<void> {
  const opener = desk.button('Open the search');
  if (await opener.isVisible()) await opener.click();
  const box = desk.page.getByRole('searchbox', { name: 'Find a patient' });
  await box.fill(text);
  await box.press('Enter');
  await expect(desk.page).toHaveURL(/\/patients\?q=/);
  await desk.arrive('Patients');
}

// ---------------------------------------------------------------- visits

export type Doctor = { name: string; fee: number; followUpFee: number };

/** In the form of a visit: cards on a laptop, a list on a phone. */
export async function chooseDoctor(desk: Desk, name: string): Promise<void> {
  const list = desk.page.getByRole('combobox', { name: 'Doctor' });
  if (await list.isVisible()) {
    const option = list.locator('option').filter({ hasText: name });
    await list.selectOption(await option.getAttribute('value'));
  } else {
    await desk.page.getByRole('radio', { name }).check();
  }
}

/**
 * Whoever of the clinic's own doctors sits today and has a place left; the one that the
 * journey made is the last choice, and always possible.
 */
export async function chooseDoctorOfToday(desk: Desk): Promise<string> {
  const { page } = desk;
  const list = page.getByRole('combobox', { name: 'Doctor' });
  const cards = page.getByRole('radiogroup', { name: 'Doctor' }).locator('label');
  const texts = (await list.isVisible())
    ? await list.locator('option:not([disabled])').allTextContents()
    : await cards.locator('> span').evaluateAll((all) =>
        // The name, then the speciality with "not today" or "away" behind it.
        all.map((card) => [...card.children].map((part) => part.textContent).join(', '))
      );
  const today = texts.filter((text) => !/(not today|away)$/.test(text));
  const names = today.map((text) => text.split(',')[0]!);
  for (const name of names.sort(
    (a, b) => Number(SMOKE.test(a)) - Number(SMOKE.test(b))
  )) {
    await chooseDoctor(desk, name);
    await expect(page.getByRole('radiogroup', { name: 'Sitting' })).toBeVisible();
    if (await desk.main.getByText(/^Token \d+$/).isVisible()) return name;
  }
  throw new Error(`No doctor has a place left today: ${texts.join('; ')}`);
}

/** The price on the card of this kind of visit. */
export async function feeOf(desk: Desk, kind: 'New visit' | 'Follow-up') {
  const card = desk.page
    .getByRole('radiogroup', { name: 'Visit type' })
    .locator('label')
    .filter({ hasText: kind });
  return rupeesIn((await card.textContent())!);
}

/** "Visit booked" is on screen: the token and, once paid, the bill. */
export async function bookedVisit(desk: Desk): Promise<{ token: string; id: string }> {
  await desk.arrive('Visit booked');
  const token = await desk.main.getByText(/^Token \d+$/).innerText();
  const id = new URL(desk.page.url()).searchParams.get('booked')!;
  return { token: token.replace('Token ', ''), id };
}

export type Bill = { no: string; address: string };
const BILL_TITLES = {
  OPD: /^Bill OPD\//,
  IPD: /^Bill IPD\//,
  PH: /^Bill PH\//,
  LAB: /^Bill LAB\//,
};
type Series = keyof typeof BILL_TITLES;

/** The link to a bill on this screen, such as "OPD/26-27/000123". */
export async function billOnScreen(desk: Desk, series: Series): Promise<Bill> {
  const link = desk.main.getByRole('link', { name: `${series}/` });
  return { no: await link.innerText(), address: (await link.getAttribute('href'))! };
}

/** The bill that was just made is on screen. */
export async function newBill(desk: Desk, series: Series): Promise<Bill> {
  await desk.arrive(BILL_TITLES[series]);
  const title = await desk.page.getByRole('heading', { level: 1 }).innerText();
  return { no: title.replace('Bill ', ''), address: new URL(desk.page.url()).pathname };
}

export async function openBill(desk: Desk, bill: Bill): Promise<void> {
  await desk.open(bill.address, `Bill ${bill.no}`);
}

/** OPD on this day, with this doctor's list. */
export async function openDoctorDay(desk: Desk, doctor: string, days = 0) {
  if (days === 0) await desk.menu('OPD');
  else await desk.open(`/opd?date=${inDays(days)}`, 'OPD');
  const doctors = desk.page.getByRole('navigation', { name: 'Doctors' });
  await doctors.getByRole('link', { name: doctor }).click();
  await expect(listOf(desk, doctor)).toBeVisible();
  await desk.inspect();
}

export const listOf = (desk: Desk, doctor: string) =>
  desk.page.getByRole('region', { name: `${doctor}, ` });

/** How many places of this doctor's list are taken. */
export async function placesTaken(desk: Desk, doctor: string): Promise<number> {
  const text = await listOf(desk, doctor)
    .getByText(/^\d+ of \d+ booked$/)
    .innerText();
  return parseInt(text, 10);
}

/** Beside the list, or on a phone in place of it. */
export async function openVisit(desk: Desk, patient: Person): Promise<Locator> {
  await desk.row(patient.name).getByRole('link', { name: patient.name }).click();
  const pane = desk.page.getByRole('region', { name: `Visit of ${patient.name}` });
  await expect(pane).toBeVisible();
  await desk.inspect();
  return pane;
}

export async function backToList(desk: Desk): Promise<void> {
  await desk.isQuiet();
  const back = desk.page.getByRole('link', { name: 'Back to the list' });
  if (await back.isVisible()) await back.click();
}

// ---------------------------------------------------------------- money

export type Mode = 'Cash' | 'UPI' | 'Card' | 'Bank';
const MODES: Mode[] = ['Cash', 'UPI', 'Card', 'Bank'];
type Taken = { receipt: string; patient: string; mode: Mode; amount: number };
type DayEnd = { totals: Record<Mode | 'Total', number>; payments: Taken[] };

/** A journey can go on past midnight: the money is that of both days. */
const FIRST_DAY = istDate();

/** The day-end collection of this login, which has to add up. */
export async function dayEnd(desk: Desk): Promise<DayEnd> {
  const all: DayEnd = {
    totals: { Cash: 0, UPI: 0, Card: 0, Bank: 0, Total: 0 },
    payments: [],
  };
  for (const day of new Set([FIRST_DAY, istDate()])) {
    await desk.open(`/reports/day-end?date=${day}`, /^(My|Day-end) collection$/);
    const { totals, payments } = await readDayEnd(desk);
    for (const mode of [...MODES, 'Total'] as const) all.totals[mode] += totals[mode];
    all.payments.push(...payments);
  }
  for (const mode of MODES) {
    const inMode = all.payments.filter((payment) => payment.mode === mode);
    expect(sum(inMode.map(({ amount }) => amount)), `payments by ${mode}`).toBe(
      all.totals[mode]
    );
  }
  const { Total, ...byMode } = all.totals;
  expect(sum(Object.values(byMode)), 'all modes together').toBe(Total);
  return all;
}

export async function readDayEnd(desk: Desk): Promise<DayEnd> {
  const total = desk.main.getByText('Total collected', { exact: true });
  const nothing = desk.main.getByText('No money taken on this day');
  await expect(total.or(nothing)).toBeVisible();
  const totals = { Cash: 0, UPI: 0, Card: 0, Bank: 0, Total: 0 };
  if (await nothing.isVisible()) return { totals, payments: [] };

  const numbers = await desk.main
    .locator('dl')
    .first()
    .locator('> div')
    .evaluateAll((all) =>
      all.map((box) => [
        box.querySelector('dt')!.textContent!,
        box.querySelector('dd')!.textContent!,
      ])
    );
  for (const [label, amount] of numbers) {
    const mode = label === 'Total collected' ? 'Total' : (label as Mode);
    totals[mode] = rupeesIn(amount!);
  }
  // The list is closed at first, so it is read and not looked at.
  const rows = await desk.main.locator('#payments tbody tr').evaluateAll((all) =>
    all.map((row) => {
      const cell = (label: string) => row.querySelector(`td[data-label="${label}"]`)!;
      return {
        receipt: cell('Receipt').textContent!.trim(),
        patient: cell('Patient').textContent!,
        mode: /(Cash|UPI|Card|Bank)/.exec(cell('Mode').textContent!)![1]!,
        amount: cell('Amount').textContent!,
      };
    })
  );
  return {
    totals,
    payments: rows.map((row) => ({
      ...row,
      mode: row.mode as Mode,
      amount: rupeesIn(row.amount),
    })),
  };
}

/**
 * The day-end collection of `till` changes by exactly this much, and nothing else does.
 * What others take at the same time with the same login is left out.
 */
export async function expectMoney(
  clinic: Clinic,
  till: Desk,
  expected: Partial<Record<Mode, number>>,
  act: () => Promise<void>
): Promise<void> {
  const before = await dayEnd(till);
  await act();
  const after = await dayEnd(till);
  const ofOthers = ({ payments }: DayEnd, mode: Mode) =>
    sum(
      payments
        .filter(
          (payment) => payment.mode === mode && !payment.patient.includes(clinic.tag)
        )
        .map(({ amount }) => amount)
    );
  const change = (mode: Mode) =>
    sum([
      after.totals[mode],
      -before.totals[mode],
      -ofOthers(after, mode),
      ofOthers(before, mode),
    ]);
  expect(
    Object.fromEntries(MODES.map((mode) => [mode, change(mode)])),
    `day-end collection of ${till.name}`
  ).toEqual({ Cash: 0, UPI: 0, Card: 0, Bank: 0, ...expected });
}

/** The counting of cash: right, too little and too much. */
export async function countCash(desk: Desk): Promise<void> {
  await desk.menu('My collection');
  const { totals } = await readDayEnd(desk);
  expect(totals.Cash, 'this login has taken cash today').toBeGreaterThan(0);
  const counted = desk.page.getByLabel('Cash counted');
  await counted.fill(String(totals.Cash));
  await expect(desk.main.getByText('Matches', { exact: true })).toBeVisible();
  await counted.fill(String(totals.Cash - 1));
  await expect(desk.main.getByText('₹1 short', { exact: true })).toBeVisible();
  await counted.fill(String(totals.Cash + 1));
  await expect(desk.main.getByText('₹1 over', { exact: true })).toBeVisible();
  // The link opens the list below it.
  await desk.page.getByRole('link', { name: 'list of payments' }).click();
  const list = desk.page.getByRole('table', { name: /^All payments and refunds/ });
  await expect(list).toBeVisible();
  await expect(list.getByRole('row').last()).toContainText(inr(totals.Total));
}

/** The amount next to a label in a box of sums, such as "Balance due". */
export const amountOf = (desk: Desk, label: string) =>
  desk.main.locator(`p:has(> span:text-is("${label}"))`).locator('span').last();

export const paymentsOnBill = (desk: Desk) =>
  desk.page.getByRole('table', { name: 'Payments and refunds on this bill' });

/** The number in the link to a receipt or voucher, which also has its date. */
export async function receiptNo(payment: Locator): Promise<string> {
  const link = await payment.getByRole('link').first().innerText();
  return /RCP\/\S+/.exec(link)![0];
}

/** On a bill, in a pane or on a stay: "Take payment" or "Take deposit". */
export async function takeMoney(
  desk: Desk,
  button: 'Take payment' | 'Take deposit',
  { mode, amount }: { mode: Mode; amount: number },
  { isDouble = false } = {}
): Promise<void> {
  await desk.button(button).click();
  const dialog = desk.dialog(button);
  await dialog.getByRole('radio', { name: mode }).check();
  await dialog.getByLabel('Amount received').fill(String(amount));
  const save = dialog.getByRole('button', { name: 'Save payment' });
  await (isDouble ? save.dblclick() : save.click());
  await expect(dialog).toBeHidden();
  await desk.isQuiet();
}

// ---------------------------------------------------------------- files and paper

/** Clicks "Download CSV" and reads the file, line by line. */
export async function downloadCsv(
  desk: Desk
): Promise<{ name: string; rows: string[][] }> {
  const download = desk.page.waitForEvent('download');
  await desk.page.getByRole('link', { name: 'Download CSV' }).click();
  const file = await download;
  const text = await readFile(await file.path(), 'utf8');
  const lines = text
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n');
  const cells = (line: string) =>
    [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(
      ([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain!
    );
  return { name: file.suggestedFilename(), rows: lines.map(cells) };
}

/** "Print" opens the printer's window, and the paper has nothing of the screen on it. */
export async function pressPrint(desk: Desk): Promise<void> {
  const { page } = desk;
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await desk.main.getByRole('button', { name: 'Print', exact: true }).click();
  await expect(page.locator('body[data-printed]')).toHaveCount(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('banner')).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeHidden();
  await expect(page.getByRole('button')).toHaveCount(0);
  await page.emulateMedia({ media: null });
}

/** From a bill, a booked visit or a pane to its paper. */
export async function openPaper(desk: Desk): Promise<Locator> {
  await desk.follow(
    desk.main.getByRole('link', { name: 'Print', exact: true }),
    'Print bill'
  );
  return desk.main.getByRole('article');
}

// ---------------------------------------------------------------- what the owner sets up

type NewDoctor = Doctor & { share: string };

/** Sits every day from morning to night, so that a visit can be booked at any time. */
export async function addDoctor(
  boss: Desk,
  { name, fee, followUpFee, share }: NewDoctor
): Promise<void> {
  await boss.open('/settings/doctors', 'Doctors');
  await boss.button('Add doctor').click();
  const dialog = boss.dialog('Add doctor');
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByLabel('Speciality').fill('Testing');
  await dialog.getByLabel('New visit fee').fill(String(fee));
  await dialog.getByLabel('Follow-up fee').fill(String(followUpFee));
  await dialog.getByLabel("Doctor's share").fill(share);
  await dialog.getByRole('button', { name: 'Save and add sittings' }).dblclick();
  await boss.arrive(name);
  for (const day of await boss.main.getByRole('checkbox').all()) await day.check();
  await boss.page.getByLabel('From', { exact: true }).fill('00:00');
  await boss.page.getByLabel('To', { exact: true }).fill('23:59');
  await boss.page.getByLabel('Most patients').fill('50');
  await boss.button('Save sitting').click();
  await expect(boss.main.getByRole('listitem')).toHaveCount(7);
  await expect(boss.main.getByRole('listitem').first()).toContainText(
    '12:00 am to 11:59 pm'
  );
}

export type Service = { name: string; price: number };
type Department = 'opd' | 'ipd' | 'lab';

export async function addService(
  boss: Desk,
  department: Department,
  { name, price }: Service,
  { isDoctorFee = false } = {}
): Promise<void> {
  await boss.open(`/settings/services?dept=${department}`, 'Price lists');
  await boss.page.getByLabel('Name', { exact: true }).fill(name);
  await boss.page.getByLabel('Price (₹)').fill(String(price));
  if (isDoctorFee)
    await boss.page.getByRole('checkbox', { name: /^Doctor's fee/ }).check();
  await boss.button('Add').dblclick();
  await expect(serviceLine(boss, name)).toContainText(inr(price));
  await boss.isQuiet();
  await expect(serviceLine(boss, name)).toHaveCount(1);
}

export const serviceLine = (boss: Desk, name: string) =>
  boss.main.getByRole('listitem').filter({ hasText: name });

// ---------------------------------------------------------------- stock

export type Batch = { no: string; expiry: string; packs: number; mrp: number };

/** `MM/YYYY`, this many months from now. */
export function monthsAhead(months: number): string {
  const [year, month] = istDate().split('-').map(Number);
  const then = new Date(Date.UTC(year!, month! - 1 + months, 1));
  return `${String(then.getUTCMonth() + 1).padStart(2, '0')}/${then.getUTCFullYear()}`;
}

/** Saves a new medicine and ends on the delivery that is asked for next. */
export async function addMedicine(
  desk: Desk,
  name: string,
  lowStockAt: number
): Promise<void> {
  await desk.open('/pharmacy/medicines', 'Medicines');
  await desk.button('Add medicine').click();
  const dialog = desk.dialog('Add medicine');
  await dialog.getByLabel('Name and strength').fill(name);
  await dialog.getByLabel('Manufacturer').fill('Smoke Pharma');
  await dialog.getByLabel('Running low at').fill(String(lowStockAt));
  await dialog.getByRole('button', { name: 'Add medicine' }).dblclick();
  await desk.arrive(WORDS.stockInTitle);
}

/** On the delivery screen, with one row of this medicine there already. */
export async function receiveStock(desk: Desk, name: string, batches: Batch[]) {
  const rows = desk.page.getByRole('group', { name });
  const next = desk.page.getByRole('combobox', { name: WORDS.medicineBox });
  for (const [i, batch] of batches.entries()) {
    if (i > 0) {
      await next.fill(name);
      await desk.page.getByRole('option', { name }).click();
    }
    const row = rows.nth(i);
    await row.getByLabel('Batch number').fill(batch.no);
    await row.getByLabel('Expiry').fill(batch.expiry);
    await row.getByLabel('Packs received').fill(String(batch.packs));
    await row.getByLabel('Pack size').fill('10');
    await row.getByLabel('Pack MRP').fill(String(batch.mrp));
  }
  await desk.button('Add stock').dblclick();
  await expect(desk.page.getByRole('heading', { name: 'Stock added' })).toBeVisible();
  await desk.inspect();
  await expect(desk.page.getByRole('heading', { name: 'Stock added' })).toBeVisible();
}

export async function openMedicine(desk: Desk, name: string): Promise<void> {
  await desk.open('/pharmacy/medicines', 'Medicines');
  await desk.page.getByLabel('Find a medicine').fill(name);
  await expect(desk.row(name)).toHaveCount(1);
  await desk.follow(desk.row(name).getByRole('link', { name }), name);
}

/** On its page, and in the list of all medicines. */
export async function expectStock(desk: Desk, name: string, tablets: number) {
  await openMedicine(desk, name);
  await expect(desk.main.getByText(`${tablets} tablets in stock`)).toBeVisible();
  await desk.open('/pharmacy/medicines', 'Medicines');
  await desk.page.getByLabel('Find a medicine').fill(name);
  await expect(desk.row(name)).toContainText(`${tablets} tablets`);
}

/** In the form of a sale; the quantity is in tablets. */
export async function addToSale(desk: Desk, medicine: string, qty: number) {
  await desk.page.getByRole('combobox', { name: WORDS.medicineBox }).fill(medicine);
  await desk.page.getByRole('option', { name: medicine }).click();
  await desk.page.getByLabel(`Quantity of ${medicine}`).fill(String(qty));
}

// ---------------------------------------------------------------- stays

export async function admit(desk: Desk, patient: Person, doctor: string) {
  await desk.open('/ipd/new', 'Admit patient');
  await pickPatient(desk, patient);
  const doctors = desk.page.getByLabel('Doctor', { exact: true });
  const option = doctors.locator('option').filter({ hasText: doctor });
  await doctors.selectOption(await option.getAttribute('value'));
  await desk.page.getByLabel('Room or bed').fill('Smoke room 1');
  await desk.button('Admit patient').dblclick();
  await desk.arrive(patient.name);
  await expect(desk.main.getByText('Admitted now', { exact: true })).toBeVisible();
}

export async function chargeOther(
  desk: Desk,
  item: Service,
  { isDouble = false } = {}
): Promise<void> {
  await desk.page.getByLabel('Service', { exact: true }).selectOption('Other item');
  await desk.page.getByLabel('What it is for').fill(item.name);
  await desk.page.getByLabel('Amount', { exact: false }).fill(String(item.price));
  const add = desk.button('Add');
  await (isDouble ? add.dblclick() : add.click());
  await expect(desk.main.getByText(/^Added: /)).toContainText(inr(item.price));
  await desk.isQuiet();
}

// ---------------------------------------------------------------- putting things back

const FOOTER = 'Line at the end of every receipt';
export const footerBox = (boss: Desk) => boss.page.getByLabel(FOOTER);

export async function saveClinic(boss: Desk): Promise<void> {
  await boss.button('Save clinic details').click();
  await expect(boss.page.getByText('Saved.')).toBeVisible();
}

/** Without what a journey put behind it. */
export const withoutSmoke = (text: string) => text.replace(/\s*\bSmoke [a-z]+$/, '');

/**
 * Leaves the clinic as it was: takes off every list what a journey added, also one that
 * was stopped halfway on another day, and undoes its change to the clinic's details.
 * Bills, visits and patients stay, as they do in life.
 */
export async function putAway(clinic: Clinic): Promise<void> {
  const boss = await clinic.desk('owner');
  await boss.open('/settings/clinic', 'Clinic details');
  const footer = await footerBox(boss).inputValue();
  if (footer !== withoutSmoke(footer)) {
    await footerBox(boss).fill(withoutSmoke(footer));
    await saveClinic(boss);
  }

  const desk = await clinic.desk('front_desk');
  await forEachLeft(
    desk,
    () => desk.open('/ipd', WORDS.ipdTitle),
    () =>
      desk.page
        .getByRole('table', { name: WORDS.ipdTable })
        .getByRole('link', { name: SMOKE }),
    async (stay) => {
      await desk.follow(stay, SMOKE);
      // Without a charge there is no final bill, and without that no discharge.
      await chargeOther(desk, { name: 'Smoke leftover', price: 1 });
      await desk.follow(
        desk.main.getByRole('link', { name: 'Discharge', exact: true }),
        /^Discharge /
      );
      await desk.button('Discharge and make final bill').click();
      await desk.arrive(/^Bill IPD\//);
    }
  );

  const lab = await clinic.desk('lab');
  await forEachLeft(
    lab,
    () => lab.open('/lab', 'Lab'),
    () => lab.row(SMOKE),
    async (job) => {
      const next = job.getByRole('button');
      if ((await next.innerText()) === 'Mark sample taken') {
        await next.click();
        await expect(next).toHaveText('Mark report ready');
      }
      await next.click();
      await expect(lab.main.getByText(/^Report ready for/)).toBeVisible();
    }
  );

  const pharmacy = await clinic.desk('pharmacy');
  await forEachLeft(
    pharmacy,
    () => pharmacy.open('/pharmacy/medicines', 'Medicines'),
    () => pharmacy.row(SMOKE).filter({ hasNotText: 'No longer sold' }).getByRole('link'),
    async (medicine) => {
      await pharmacy.follow(medicine, SMOKE);
      await takeOffSale(pharmacy);
    }
  );

  await forEachLeft(
    boss,
    () => boss.open('/settings/doctors', 'Doctors'),
    () => boss.row(SMOKE).filter({ hasNotText: WORDS.doctorRemoved }).getByRole('link'),
    async (doctor) => {
      await boss.follow(doctor, SMOKE);
      await takeDoctorOff(boss);
    }
  );
  for (const department of ['opd', 'ipd', 'lab']) {
    await forEachLeft(
      boss,
      () => boss.open(`/settings/services?dept=${department}`, 'Price lists'),
      () => boss.button(/^Change .*\bSmoke\b/),
      async (change) => {
        await change.click();
        await boss.button(WORDS.removePrice).click();
        await expect(boss.button(WORDS.removePrice)).toBeHidden();
      }
    );
  }
  await forEachLeft(
    boss,
    () => boss.open('/settings/staff', 'Staff logins'),
    () => boss.row(SMOKE).filter({ hasNotText: 'No access' }).getByRole('button'),
    async (member) => {
      await member.click();
      await removeAccess(boss);
    }
  );
}

/** Opens the list again after each one, until none is left. */
async function forEachLeft(
  desk: Desk,
  openList: () => Promise<void>,
  left: () => Locator,
  putAwayOne: (first: Locator) => Promise<void>
) {
  await openList();
  for (let count = await left().count(); count > 0; count--) {
    await putAwayOne(left().first());
    await desk.isQuiet();
    await openList();
    await expect(left()).toHaveCount(count - 1);
  }
}

/** On the page of a medicine: takes out all that is left, then ends its sale. */
export async function takeOffSale(desk: Desk): Promise<void> {
  const batches = desk.page
    .getByRole('table', { name: /^Batches in stock/ })
    .getByRole('button', { name: WORDS.correctStock });
  for (let count = await batches.count(); count > 0; count--) {
    const row = desk.page
      .getByRole('table', { name: /^Batches in stock/ })
      .getByRole('row')
      .filter({ has: desk.button(WORDS.correctStock) })
      .first();
    const left = /([\d,]+) tablets?/.exec(
      (await row.locator('td[data-label="In stock"]').textContent())!
    )![1]!;
    await row.getByRole('button', { name: WORDS.correctStock }).click();
    const dialog = desk.dialog(WORDS.correctStockWindow);
    await dialog.getByLabel('How many').fill(left.replaceAll(',', ''));
    await dialog.getByLabel('Reason').fill('Smoke test is over');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(batches).toHaveCount(count - 1);
  }
  await expect(desk.main.getByText('Out of stock')).toBeVisible();
  await desk.button('Edit medicine').click();
  const dialog = desk.dialog('Edit medicine');
  await dialog.getByRole('checkbox', { name: /^No longer sold/ }).check();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toBeHidden();
  await expect(desk.main.getByText('No longer sold').first()).toBeVisible();
}

/** On the page of a doctor. */
export async function takeDoctorOff(boss: Desk): Promise<void> {
  await boss.button(WORDS.removeDoctor).click();
  await boss
    .dialog(/^Remove .*\?$/)
    .getByRole('button', { name: WORDS.removeDoctor })
    .click();
  await expect(boss.button('Put doctor back')).toBeVisible();
}

/** In the window of a staff member. */
export async function removeAccess(boss: Desk): Promise<void> {
  await boss.button('Remove access').click();
  await boss
    .dialog(/^Remove access for/)
    .getByRole('button', { name: 'Remove access' })
    .click();
  await expect(boss.page.getByText('This person cannot sign in.')).toBeVisible();
  await boss.page.keyboard.press('Escape');
  await expect(boss.page.getByRole('dialog')).toHaveCount(0);
}
