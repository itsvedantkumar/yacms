import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import { istDate } from '../../src/domain/dates';
import { openMenu } from './fixtures';
import { type Clinic, type Desk, PATIENCE } from './live-product-kit';
import { sheetsOf } from './pdf';
import { enterSearch } from './screens';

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
  addStockLink: 'Add stock of this medicine',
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
  /** What a public demo has at `/` for whoever is not signed in. It shows no records. */
  frontPageTitle: /^Clinic software your front\sdesk can use on day one$/,
  /** The answer to what could keep the next visitor out. */
  switchedOff: 'This is switched off in the public demo.',
  sendBill: 'Send bill on WhatsApp',
  welcome: 'Send welcome on WhatsApp',
  askForReview: 'Ask for a Google review',
  showReviewCode: 'Show review code',
};

/** What the owner has written in the settings and patients read in their messages. */
export type ClinicDetails = { name: string; welcome: string; reviewLink: string };

export async function readDetails(boss: Desk): Promise<ClinicDetails> {
  await boss.open('/settings/clinic', 'Clinic details');
  const box = (label: string) => boss.page.getByLabel(label).inputValue();
  return {
    name: await box('Clinic name'),
    welcome: await box('Welcome message'),
    reviewLink: await box('Google review link'),
  };
}

/** The name of whoever is signed in: at the top on a laptop, in the menu on a phone. */
export async function nameOf(desk: Desk): Promise<string> {
  await desk.page.goto('/');
  await openMenu(desk.page);
  const shown = desk.page.locator('p[title]').filter({ visible: true });
  const name = await shown.innerText();
  await desk.page.goto('/');
  return name;
}

/** Names of the records that these tests make start with this. */
export const SMOKE = /\bSmoke\b/;

/** Read below the clinic's name. There nobody may change what others need to sign in. */
export const isPublicDemo = (desk: Desk) =>
  desk.page
    .getByText(/^Public demo[,.]/)
    .filter({ visible: true })
    .first()
    .isVisible();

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

export function newPerson(clinic: Clinic, firstName: string, years = '34'): Person {
  return { name: clinic.name(firstName), phone: clinic.phone(), years };
}

export async function fillPerson(form: Page | Locator, person: Person): Promise<void> {
  await form.getByLabel('Name', { exact: true }).fill(person.name);
  await form.getByRole('radio', { name: 'Female' }).check();
  await form.getByLabel('Age in years').fill(person.years);
  await form.getByLabel('Phone number').fill(person.phone);
}

/**
 * From "Register patient" to what shows the new patient. Another made-up one may have the
 * same phone number, and then it asks first.
 */
export async function pressRegister(
  form: Page | Locator,
  done: Locator,
  clickCount = 1
): Promise<void> {
  await form.getByRole('button', { name: 'Register patient' }).click({ clickCount });
  const asNew = form.getByRole('button', { name: 'No, register as new' });
  await expect(asNew.or(done)).toBeVisible({ timeout: PATIENCE });
  if (await asNew.isVisible()) await asNew.click();
  await expect(done).toBeVisible({ timeout: PATIENCE });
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

export async function openRegister(desk: Desk): Promise<void> {
  await desk.menu('Patients');
  await desk.follow(
    desk.main.getByRole('link', { name: 'Register', exact: true }),
    'Register patient'
  );
}

export async function register(desk: Desk, person: Person): Promise<Patient> {
  await openRegister(desk);
  await fillPerson(desk.page, person);
  await pressRegister(desk.page, desk.page.getByRole('heading', { name: person.name }));
  await desk.arrive(person.name);
  return patientOnScreen(desk, person);
}

/** Without leaving the form of a visit, sale or bill, as at the counter. */
export async function registerInForm(desk: Desk, person: Person): Promise<void> {
  await desk.button('Register new patient').click();
  const dialog = desk.dialog('Register new patient');
  await fillPerson(dialog, person);
  const chosen = desk.page.getByRole('group', { name: 'Patient', exact: true });
  await pressRegister(dialog, chosen.filter({ hasText: person.name }));
  await expect(dialog).toBeHidden();
}

export async function pickPatient(desk: Desk, { name }: Person): Promise<void> {
  await desk.page.getByRole('combobox', { name: 'Patient', exact: true }).fill(name);
  await desk.page.getByRole('option', { name }).click();
  await expect(desk.page.getByRole('group', { name: 'Patient' })).toContainText(name);
}

/** All that match, also when there is only one, which Enter would open. */
export async function search(desk: Desk, text: string): Promise<void> {
  await desk.open('/patients', 'Patients');
  await enterSearch(desk.page, text);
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
  // On a phone the doctors are a list to choose from.
  const list = desk.page.getByRole('combobox', { name: 'Doctors' });
  if (await list.isVisible()) {
    const option = list.locator('option').filter({ hasText: doctor });
    await list.selectOption(await option.getAttribute('value'));
  } else {
    const doctors = desk.page.getByRole('navigation', { name: 'Doctors' });
    await doctors.getByRole('link', { name: doctor }).click();
  }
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
    .getByRole('list', { name: 'Money collected' })
    .getByRole('listitem')
    .allTextContents();
  for (const text of numbers) {
    const label = /^(Total collected|Cash|UPI|Card|Bank)/.exec(text)![0];
    totals[label === 'Total collected' ? 'Total' : (label as Mode)] = rupeesIn(text);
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

/** The button that takes a fee or a balance, on a bill or in a pane, not in a row. */
export const collectButton = (desk: Desk) =>
  desk.main.locator('[data-size=normal]').filter({ hasText: /^Collect ₹/ });
export const collectWindow = (desk: Desk) => desk.dialog(/^Collect from /);

/** On a bill or in a pane "Collect", on a stay "Take deposit". */
export async function takeMoney(
  desk: Desk,
  button: 'Collect' | 'Take deposit',
  { mode, amount }: { mode: Mode; amount: number },
  { isDouble = false } = {}
): Promise<void> {
  const isBill = button === 'Collect';
  await (isBill ? collectButton(desk) : desk.button(button)).click();
  const dialog = isBill ? collectWindow(desk) : desk.dialog(button);
  await dialog.getByRole('radio', { name: mode }).check();
  if (isBill) await dialog.getByRole('button', { name: /art payment or / }).click();
  await dialog.getByLabel('Amount received').fill(String(amount));
  const save = dialog.getByRole('button', {
    name: isBill ? /^Collect ₹/ : 'Take deposit',
  });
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

/** In millimetres. All but the papers of a stay leave the size to the printer. */
const SHEETS = {
  A4: { width: 210, height: 297 },
  quarter: { width: 105, height: 148.5 },
};
const QUARTER_COLUMN_MM = 93;
const PX_PER_MM = 96 / 25.4;

/**
 * "Print" opens the printer's window, and the paper has nothing of the screen on it. Its
 * size is that of every sheet; only Chromium tells, so elsewhere the column is measured.
 */
export async function pressPrint(
  desk: Desk,
  size: keyof typeof SHEETS = 'A4'
): Promise<void> {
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
  if (size === 'quarter') {
    const { width } = (await desk.main.getByRole('article').boundingBox())!;
    expect(width / PX_PER_MM, 'width of the text').toBeLessThan(QUARTER_COLUMN_MM + 0.1);
  }
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const pdf = await page.pdf({ preferCSSPageSize: true, format: 'A4' });
    for (const { width, height } of sheetsOf(pdf)) {
      expect(width, 'width of a sheet').toBeCloseTo(SHEETS[size].width, 0);
      expect(height, 'height of a sheet').toBeCloseTo(SHEETS[size].height, 0);
    }
  }
  await page.emulateMedia({ media: null });
}

/** What WhatsApp would open with. The address is read, and nothing leaves this computer. */
export async function whatsAppMessage(
  desk: Desk,
  button: Locator
): Promise<{ to: string; text: string }> {
  const context = desk.page.context();
  const whatsApp = /^https:\/\/(wa\.me|api\.whatsapp\.com)\//;
  await context.route(whatsApp, (route) => route.fulfill({ body: 'WhatsApp' }));
  try {
    const opened = desk.page.waitForEvent('popup');
    await button.click();
    const chat = await opened;
    await chat.waitForURL(whatsApp, { timeout: PATIENCE });
    const { origin, pathname, searchParams } = new URL(chat.url());
    await chat.close();
    expect(origin).toBe('https://wa.me');
    return { to: pathname.slice(1), text: searchParams.get('text')! };
  } finally {
    await context.unroute(whatsApp);
  }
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

export type Batch = {
  no: string;
  /** `MM/YYYY`, as is the expiry. */
  mfg: string;
  expiry: string;
  packs: number;
  mrp: number;
};

/** `MM/YYYY`, this many months from now. */
export function monthsAhead(months: number): string {
  const [year, month] = istDate().split('-').map(Number);
  const then = new Date(Date.UTC(year!, month! - 1 + months, 1));
  return `${String(then.getUTCMonth() + 1).padStart(2, '0')}/${then.getUTCFullYear()}`;
}

/** In packs of ten. */
export async function fillBatch(form: Locator, batch: Batch): Promise<void> {
  await form.getByLabel('Batch number').fill(batch.no);
  await form.getByLabel('Mfg. date').fill(batch.mfg);
  await form.getByLabel('Expiry').fill(batch.expiry);
  await form.getByLabel('Packs received').fill(String(batch.packs));
  await form.getByLabel('Pack size').fill('10');
  await form.getByLabel('Pack MRP').fill(String(batch.mrp));
}

/** Fills in a new medicine with its first stock, and leaves the window open. */
export async function fillMedicine(
  desk: Desk,
  name: string,
  { lowStockAt, batch }: { lowStockAt: number; batch: Batch }
): Promise<Locator> {
  await desk.open('/pharmacy/medicines', 'Medicines');
  await desk.button('Add medicine').click();
  const dialog = desk.dialog('Add medicine');
  await dialog.getByLabel('Name and strength').fill(name);
  await dialog.getByLabel('Manufacturer').fill('Smoke Pharma');
  await dialog.getByLabel('Running low at').fill(String(lowStockAt));
  await fillBatch(dialog, batch);
  return dialog;
}

/** Ends on the page of the medicine. */
export async function saveMedicine(desk: Desk, name: string): Promise<void> {
  const dialog = desk.dialog('Add medicine');
  await dialog.getByRole('button', { name: 'Add medicine' }).dblclick();
  await desk.arrive(name);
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
    await fillBatch(rows.nth(i), batch);
  }
  await desk.button('Add stock').dblclick();
  await expect(desk.page.getByRole('heading', { name: 'Stock added' })).toBeVisible();
  await desk.inspect();
  await expect(desk.page.getByRole('heading', { name: 'Stock added' })).toBeVisible();
}

/** Its rows on the medicine list: one for each batch in stock, or one without any. */
export async function findMedicine(desk: Desk, name: string): Promise<Locator> {
  await desk.open('/pharmacy/medicines', 'Medicines');
  await desk.page.getByLabel('Find a medicine').fill(name);
  return desk.row(name);
}

export async function openMedicine(desk: Desk, name: string): Promise<void> {
  const rows = await findMedicine(desk, name);
  await desk.follow(rows.first().getByRole('link', { name }), name);
}

/** On its page, and in the list of all medicines: the total stands in the first row. */
export async function expectStock(
  desk: Desk,
  name: string,
  { tablets, batches }: { tablets: number; batches: number }
): Promise<void> {
  await openMedicine(desk, name);
  await expect(desk.main.getByText(`${tablets} tablets in stock`)).toBeVisible();
  const rows = await findMedicine(desk, name);
  await expect(rows).toHaveCount(batches);
  await expect(rows.first()).toContainText(
    batches === 1 ? `${tablets} tablets` : `${tablets} tablets in ${batches} batches`
  );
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
  // The name, then the speciality: another name may start with this one.
  const texts = await doctors.locator('option').allTextContents();
  const label = texts.find((text) => text === doctor || text.startsWith(`${doctor},`));
  if (!label) throw new Error('The doctor is not on the list of the form');
  await doctors.selectOption({ label });
  await desk.page.getByLabel('Room or bed').fill('Smoke room 1');
  await desk.button('Admit patient').dblclick();
  await desk.arrive(patient.name);
  await expect(desk.main.getByText('Admitted now', { exact: true })).toBeVisible();
}

/** One of the facts at the top of a stay, such as "Admission no.". */
export const factOf = (desk: Desk, label: string) =>
  desk.main
    .locator('dl > div')
    .filter({ has: desk.page.getByText(label, { exact: true }) })
    .locator('dd');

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

/**
 * Looks through the newest pages, because others write in the same book. With `who`, only
 * what that one did counts.
 */
export async function expectInAudit(
  boss: Desk,
  sentences: string[],
  who = ''
): Promise<void> {
  let missing = sentences;
  for (let i = 1; missing.length > 0 && i <= 10; i++) {
    const texts = await boss.main.getByRole('row').allInnerTexts();
    const entries = texts.filter((text) => text.includes(who));
    missing = missing.filter(
      (sentence) => !entries.some((entry) => entry.includes(sentence))
    );
    const older = boss.page
      .getByRole('navigation', { name: 'Pages' })
      .getByRole('link', { name: /older/i });
    if (missing.length === 0 || (await older.count()) === 0) break;
    const address = boss.page.url();
    await boss.isQuiet();
    await older.click();
    await expect(boss.page).not.toHaveURL(address);
    await boss.inspect();
  }
  expect(missing, 'sentences that are not in the audit log').toEqual([]);
}

// ---------------------------------------------------------------- putting things back

/**
 * Takes off every list what this journey added, also when it failed halfway. Bills, visits
 * and patients stay, as they do in life. What another journey left is not touched: the
 * logins that these tests use may be made-up ones too.
 */
export async function putAway(clinic: Clinic): Promise<void> {
  const { tag } = clinic;
  const boss = await clinic.desk('owner');
  const desk = await clinic.desk('front_desk');
  await forEachLeft(
    desk,
    () => desk.open('/ipd', WORDS.ipdTitle),
    () =>
      desk.page
        .getByRole('table', { name: WORDS.ipdTable })
        .getByRole('link', { name: tag }),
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
    () => lab.row(tag),
    async (job) => {
      const next = job.getByRole('button');
      if ((await next.innerText()) === 'Mark sample taken') {
        await next.click();
        await expect(next).toHaveText('Mark report ready');
      }
      await next.click();
      await expect(lab.page.getByText(/^Report ready for/)).toBeVisible();
    }
  );

  const pharmacy = await clinic.desk('pharmacy');
  await forEachLeft(
    pharmacy,
    async () => {
      await findMedicine(pharmacy, tag);
    },
    () => pharmacy.row(tag).filter({ hasNotText: 'No longer sold' }).getByRole('link'),
    async (medicine) => {
      await pharmacy.follow(medicine, SMOKE);
      await takeOffSale(pharmacy);
    }
  );

  await forEachLeft(
    boss,
    () => boss.open('/settings/doctors', 'Doctors'),
    () => boss.row(tag).filter({ hasNotText: WORDS.doctorRemoved }).getByRole('link'),
    async (doctor) => {
      await boss.follow(doctor, SMOKE);
      await takeDoctorOff(boss);
    }
  );
  for (const department of ['opd', 'ipd', 'lab']) {
    await forEachLeft(
      boss,
      () => boss.open(`/settings/services?dept=${department}`, 'Price lists'),
      () => serviceLine(boss, tag).getByRole('button', { name: /^Change/ }),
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
    () => boss.row(tag).filter({ hasNotText: 'No access' }).getByRole('button'),
    async (member) => {
      await member.click();
      await removeAccess(boss);
    }
  );
}

/** Opens the list again after each one, until none is left. One may have several rows. */
async function forEachLeft(
  desk: Desk,
  openList: () => Promise<void>,
  left: () => Locator,
  putAwayOne: (first: Locator) => Promise<void>
) {
  await openList();
  for (let count = await left().count(); count > 0; count = await left().count()) {
    await putAwayOne(left().first());
    await desk.isQuiet();
    await openList();
    await expect.poll(() => left().count()).toBeLessThan(count);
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
