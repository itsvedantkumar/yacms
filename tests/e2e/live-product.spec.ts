import { randomUUID } from 'node:crypto';
import type { Locator } from '@playwright/test';
import type { Role } from '../../src/auth/permissions';
import { formatDay } from '../../src/components/format';
import { istDate } from '../../src/domain/dates';
import {
  cardOf,
  expect,
  HOME_TITLE,
  openMenu,
  startAgain,
  temporaryPassword,
} from './fixtures';
import {
  type Clinic,
  type Desk,
  entryName,
  PATIENCE,
  test,
  typeSecret,
} from './live-product-kit';
import {
  addDoctor,
  addService,
  addToSale,
  admit,
  amountOf,
  backToList,
  type Bill,
  billOnScreen,
  bookedVisit,
  chargeOther,
  chooseDoctor,
  collectButton,
  collectWindow,
  type ClinicDetails,
  countCash,
  dayEnd,
  type Doctor,
  downloadCsv,
  expectInAudit,
  expectMoney,
  expectStock,
  factOf,
  fillMedicine,
  fillPerson,
  findMedicine,
  idIn,
  inDays,
  inr,
  isPublicDemo,
  listOf,
  monthsAhead,
  nameOf,
  newBill,
  newPerson,
  openBill,
  openDoctorDay,
  openMedicine,
  openPaper,
  openRegister,
  openVisit,
  type Patient,
  patientOnScreen,
  paymentsOnBill,
  type Person,
  pickPatient,
  placesTaken,
  pressPrint,
  pressRegister,
  putAway,
  readDayEnd,
  readDetails,
  receiptNo,
  receiveStock,
  register,
  registerInForm,
  removeAccess,
  rupeesIn,
  saveMedicine,
  search,
  serviceLine,
  SMOKE,
  sum,
  takeDoctorOff,
  takeMoney,
  takeOffSale,
  whatsAppMessage,
  WORDS,
} from './live-product-steps';

/*
 * Everything each person in the clinic does in a day, from start to finish, on a deployed
 * demo or a copy of a clinic (then with `LIVE_PRIVATE=1`, which keeps no picture of its
 * patients), never on a clinic in use: it takes bill and receipt numbers. It has records of
 * its own and changes no others, so every number is compared with what it was a moment
 * before.
 *
 * One journey is one role and one test; a job is a step. All jobs are done even when an
 * earlier one fails, and the end of the journey lists the failed ones. Whatever the
 * journey added to the lists of the clinic is taken off again, see `putAway`.
 */

// Recorded by the kit instead: only after the sign-in, and only what went wrong.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.setTimeout(30 * 60_000);
test.afterEach(async ({ clinic }) => {
  const boss = await clinic.desk('owner');
  await clinic.job('take it all off the lists again', boss, () => putAway(clinic));
});

test('front desk', async ({ clinic }) => {
  const desk = await clinic.desk('front_desk');
  // The money is read in a second tab, so that the first stays where the work is.
  const till = await clinic.secondWindow(desk);
  const boss = await clinic.desk('owner');
  const pharmacy = await clinic.desk('pharmacy');
  const lab = await clinic.desk('lab');
  const { page } = desk;

  const doctor = { name: clinic.name('Dr'), fee: 500, followUpFee: 200, share: '62.5' };
  const dressing = { name: clinic.name('dressing'), price: 120 };
  const room = { name: clinic.name('room'), price: 1500 };
  const round = { name: clinic.name('round'), price: 700 };
  const bloodTest = { name: clinic.name('blood test'), price: 300 };
  const medicine = clinic.name('tablet');
  let details: ClinicDetails;
  await clinic.job('the owner and the pharmacy prepare', boss, async () => {
    details = await readDetails(boss);
    await addDoctor(boss, doctor);
    await addService(boss, 'opd', dressing);
    await addService(boss, 'ipd', room);
    await addService(boss, 'ipd', round, { isDoctorFee: true });
    await addService(boss, 'lab', bloodTest);
    const dates = { mfg: monthsAhead(-3), expiry: monthsAhead(18) };
    const batch = { no: 'SMOKE1', ...dates, packs: 3, mrp: 100 };
    await fillMedicine(pharmacy, medicine, { lowStockAt: 5, batch });
    await saveMedicine(pharmacy, medicine);
  });

  let asha: Patient;
  await clinic.job('register a patient, once for two clicks', desk, async () => {
    const person = newPerson(clinic, 'Asha');
    await openRegister(desk);
    // A page that is loaded again in the middle still takes a patient.
    await fillPerson(page, person);
    await page.reload();
    await desk.arrive('Register patient');
    await fillPerson(page, person);
    await pressRegister(page, page.getByRole('heading', { name: person.name }), 2);
    await desk.arrive(person.name);
    asha = await patientOnScreen(desk, person);
    await expect(desk.main.getByText(`${asha.uhid}, 34 y, Female`)).toBeVisible();
    await expect(desk.main.getByText('No visits or bills yet')).toBeVisible();
    await search(desk, asha.phone);
    await expect(desk.row(asha.name)).toHaveCount(1);
  });

  await clinic.job('welcome a new patient on WhatsApp', desk, async () => {
    await desk.open(`/patients/${asha.id}`, asha.name);
    const { to, text } = await whatsAppMessage(desk, desk.button(WORDS.welcome));
    expect(to).toBe(`91${asha.phone}`);
    // The owner may have written another text, which says less.
    for (const [word, value] of [
      ['{clinic}', details.name],
      ['{name}', asha.name],
      ['{patient_id}', asha.uhid],
    ] as const) {
      if (details.welcome.includes(word)) expect(text).toContain(value);
    }
    expect(text, 'words that are not filled in').not.toMatch(/\{\w+\}/);
    await page.reload();
    await desk.arrive(asha.name);
    await expect(desk.main.getByRole('link', { name: 'New visit' })).toBeVisible();
    await expect(desk.button(WORDS.welcome)).toHaveCount(0);
    // Without a phone number there is nobody to send it to.
    await register(desk, { ...newPerson(clinic, 'Mute'), phone: '' });
    await expect(cardOf(page, 'Details')).toContainText('Phone numberNot given');
    await expect(desk.button(WORDS.welcome)).toHaveCount(0);
  });

  await clinic.job('find a patient by name, phone and ID', desk, async () => {
    for (const text of [asha.name, asha.name.toUpperCase(), asha.phone, asha.uhid]) {
      await search(desk, text);
      await expect(desk.row(asha.uhid)).toHaveCount(1);
    }
    await search(desk, clinic.name('Nobody'));
    await expect(desk.row(SMOKE)).toHaveCount(0);
    await search(desk, asha.uhid);
    await desk.follow(desk.main.getByRole('link', { name: asha.name }), asha.name);
  });

  await clinic.job('is told that a patient is already registered', desk, async () => {
    await openRegister(desk);
    await fillPerson(page, { ...asha, name: clinic.name('Ashaa') });
    await desk.button('Register patient').click();
    await expect(page.getByText('Already registered? Pick one')).toBeVisible();
    await desk.follow(page.getByRole('button', { name: asha.name }), asha.name);
    await search(desk, asha.phone);
    await expect(desk.row(clinic.tag)).toHaveCount(1);
  });

  await clinic.job('edit a patient', desk, async () => {
    await desk.open(`/patients/${asha.id}`, asha.name);
    await desk.follow(page.getByRole('link', { name: 'Edit details' }), 'Edit patient');
    const phone = page.getByLabel('Phone number');
    await phone.fill('12345');
    await desk.button('Save changes').click();
    await expect(phone).toHaveAttribute('aria-invalid', 'true');
    asha = { ...asha, ...newPerson(clinic, 'Asha Rani', '35') };
    await fillPerson(page, asha);
    await page.getByLabel('Address').fill('12 Smoke Lane');
    await desk.button('Save changes').click();
    await desk.arrive(asha.name);
    await expect(desk.main.getByText(`${asha.uhid}, 35 y, Female`)).toBeVisible();
    await expect(desk.main.getByText('12 Smoke Lane')).toBeVisible();
    await search(desk, asha.phone);
    await expect(desk.row(asha.name)).toHaveCount(1);
  });

  let ashaBill: Bill;
  await clinic.job('a new visit paid in cash, once for two clicks', desk, async () => {
    await desk.start('New visit', 'New visit');
    await pickPatient(desk, asha);
    await chooseDoctor(desk, doctor.name);
    await expect(page.getByRole('radio', { name: 'New visit ₹500' })).toBeChecked();
    const visitsBefore = await homeNumber(till, 'OPD visits today');
    const collectedBefore = await homeNumber(till, 'You collected today');
    await expectMoney(clinic, till, { Cash: doctor.fee }, async () => {
      await page.getByLabel('Cash given by patient').fill(String(doctor.fee + 120));
      await expect(desk.main.getByText(`Give back ₹120`)).toBeVisible();
      await desk.button('Book and collect fee').dblclick();
      const { token } = await bookedVisit(desk);
      ashaBill = await billOnScreen(desk, 'OPD');
      await expect(desk.main.getByText('Paid', { exact: true })).toBeVisible();
      const paper = await openPaper(desk);
      await expect(paper).toContainText('Bill cum Receipt');
      await expect(paper).toContainText(ashaBill.no);
      await expect(paper).toContainText(asha.name);
      await expect(paper).toContainText(asha.uhid);
      await expect(paper).toContainText(token);
      await expect(paper).toContainText(`Consultation, ${doctor.name}`);
      await expect(paper).toContainText('Paid by Cash');
      await expect(paper).toContainText('Rupees Only');
      await pressPrint(desk);
    });
    await openDoctorDay(desk, doctor.name);
    await expect(desk.row(asha.name)).toHaveCount(1);
    await expect(desk.row(asha.name)).toContainText('Paid');
    expect(await homeNumber(till, 'OPD visits today')).toBeGreaterThan(visitsBefore);
    const collected = await homeNumber(till, 'You collected today');
    expect(collected).toBeGreaterThanOrEqual(collectedBefore + doctor.fee);
  });

  const bina = newPerson(clinic, 'Bina');
  let binaBill: Bill;
  await clinic.job('a new visit paid by UPI', desk, async () => {
    await desk.start('New visit', 'New visit');
    await registerInForm(desk, bina);
    await chooseDoctor(desk, doctor.name);
    await expectMoney(clinic, till, { UPI: doctor.fee }, async () => {
      await page.getByRole('radio', { name: 'UPI' }).check();
      await page.getByLabel('Reference number').fill('SMOKE-UPI-1');
      await desk.button('Book and collect fee').click();
      await bookedVisit(desk);
    });
    binaBill = await billOnScreen(desk, 'OPD');
    const paper = await openPaper(desk);
    await expect(paper).toContainText('Paid by UPI');
    await expect(paper).toContainText('ref. SMOKE-UPI-1');
    await expect(paper).toContainText('Five Hundred Rupees Only');
  });

  await clinic.job(
    'copy the link of a receipt and open it signed out',
    desk,
    async () => {
      await openBill(desk, binaBill);
      await desk.button('Copy link').click();
      const link = await page.getByLabel('Link to this receipt').inputValue();
      expect(new URL(link).origin).toBe(new URL(page.url()).origin);
      const patient = await clinic.stranger();
      await patient.page.goto(link);
      await patient.inspect();
      const paper = patient.page.getByRole('article');
      await expect(paper).toContainText(binaBill.no);
      await expect(paper).toContainText(bina.name);
      await expect(paper).toContainText('₹500');
      // One letter further there is no receipt.
      await patient.expecting(/^\/r\//, async () => {
        const wrong = await patient.page.goto(link.slice(0, -4) + 'AAAA');
        expect(wrong!.status()).toBe(404);
        await expect(patient.page.getByText(bina.name)).toHaveCount(0);
      });
      await patient.page.close();
    }
  );

  await clinic.job('send a receipt on WhatsApp', desk, async () => {
    await openBill(desk, binaBill);
    const { to, text } = await whatsAppMessage(desk, desk.button(WORDS.sendBill));
    expect(to).toBe(`91${bina.phone}`);
    expect(text).toContain(binaBill.no);
    expect(text).toContain('₹500');
    expect(text).toContain(`${new URL(page.url()).origin}/r/`);
  });

  const chitra = newPerson(clinic, 'Chitra');
  await clinic.job(
    'a visit with an item and a discount, paid in parts',
    desk,
    async () => {
      await desk.start('New visit', 'New visit');
      await registerInForm(desk, chitra);
      await chooseDoctor(desk, doctor.name);
      await desk.button('Add item or discount').click();
      const extras = desk.dialog('Add item or discount');
      await extras.getByRole('checkbox', { name: dressing.name }).check();
      await extras.getByLabel(`Quantity of ${dressing.name}`).fill('2');
      await extras.getByRole('button', { name: 'Add discount' }).click();
      await extras.getByLabel('Discount (₹)').fill('40');
      await extras.getByRole('button', { name: 'Done' }).click();
      const reason = extras.getByLabel('Reason for discount');
      await expect(reason).toHaveAccessibleDescription(
        'Write the reason for the discount.'
      );
      await reason.fill('Smoke discount');
      await extras.getByRole('button', { name: 'Done' }).click();
      await expect(extras).toBeHidden();

      // 500 and twice 120, less 40.
      await expect(page.getByLabel('Amount received')).toHaveValue('700');
      await desk.button('Split the payment').click();
      const first = page.getByRole('group', { name: 'Payment 1' });
      const second = page.getByRole('group', { name: 'Payment 2' });
      await first.getByLabel('Amount received').fill('200');
      await second.getByRole('radio', { name: 'UPI' }).check();
      await expect(second.getByLabel('Amount received')).toHaveValue('500');
      await expectMoney(clinic, till, { Cash: 200, UPI: 500 }, async () => {
        await desk.button('Book and collect fee').click();
        await bookedVisit(desk);
      });
      const bill = await billOnScreen(desk, 'OPD');
      await openBill(desk, bill);
      await expect(amountOf(desk, 'Paid')).toHaveText('₹700');
      await expect(amountOf(desk, 'Balance due')).toHaveText('₹0');
      await expect(desk.main.getByText('Discount reason: Smoke discount')).toBeVisible();
      await expect(paymentsOnBill(desk)).toContainText('Cash');
      await expect(paymentsOnBill(desk)).toContainText('UPI');
      await desk.open('/reports/day-end', 'My collection');
      const discounts = page.getByRole('table', { name: 'Bills with a discount' });
      const line = discounts.getByRole('row').filter({ hasText: bill.no });
      await expect(line).toContainText('₹40');
      await expect(line).toContainText('Smoke discount');
    }
  );

  await clinic.job('choose the visit type on a slow connection', desk, async () => {
    // The form asks for earlier visits as soon as the patient is known. The answer is
    // held back until the choice was made.
    const { promise: isChosen, resolve: letAnswer } = Promise.withResolvers<void>();
    await page.route(/\/opd\/new(\?|$)/, async (route) => {
      if (route.request().method() === 'POST') await isChosen;
      await route.continue();
    });
    try {
      await desk.start('New visit', 'New visit');
      await pickPatient(desk, chitra);
      await chooseDoctor(desk, doctor.name);
      const newVisit = page.getByRole('radio', { name: /^New visit/ });
      await newVisit.click();
      await expect(newVisit, 'what was clicked is chosen').toBeChecked({ timeout: 5000 });
      await expect(page.getByLabel('Amount received')).toHaveValue('500');
      letAnswer();
      await desk.isQuiet();
      await expect(desk.button('Book and collect fee')).toBeVisible();
      await expect(newVisit).toBeChecked();
      await expect(page.getByLabel('Amount received')).toHaveValue('500');
    } finally {
      letAnswer();
      await page.unrouteAll({ behavior: 'wait' });
    }
  });

  await clinic.job('start again with a half-filled form', desk, async () => {
    await desk.open('/opd/new', 'New visit');
    await pickPatient(desk, chitra);
    await startAgain(page);
    await expect(
      page.getByRole('combobox', { name: 'Patient', exact: true })
    ).toHaveValue('');
    await expect(desk.main).not.toContainText(chitra.name);
  });

  const dev = newPerson(clinic, 'Dev');
  await clinic.job('a visit booked without its fee', desk, async () => {
    const waiting = await homeNumber(till, 'Fees not collected');
    await desk.start('New visit', 'New visit');
    await registerInForm(desk, dev);
    await chooseDoctor(desk, doctor.name);
    await expectMoney(clinic, till, {}, async () => {
      await desk.button('Book only').click();
      await bookedVisit(desk);
    });
    await expect(desk.main.getByText('Fee not collected')).toBeVisible();
    expect(await homeNumber(till, 'Fees not collected')).toBeGreaterThan(waiting);
  });

  await clinic.job('collect the fee beside the list', desk, async () => {
    await openDoctorDay(desk, doctor.name);
    await expect(desk.row(dev.name)).toContainText('Collect');
    await expectMoney(clinic, till, { Cash: doctor.fee }, async () => {
      const pane = await openVisit(desk, dev);
      await pane.getByRole('button', { name: 'Collect ₹500' }).click();
      const dialog = collectWindow(desk);
      await dialog.getByRole('button', { name: 'Collect ₹500' }).dblclick();
      await expect(amountOf(desk, 'Paid')).toHaveText('₹500');
      await expect(amountOf(desk, 'Balance due')).toHaveText('₹0');
    });
    await backToList(desk);
    await expect(desk.row(dev.name)).toContainText('Paid');
  });

  await clinic.job('add an item to the paid visit', desk, async () => {
    await openDoctorDay(desk, doctor.name);
    const pane = await openVisit(desk, dev);
    const bill = pane.getByRole('link', { name: /^OPD\// });
    const billNo = await bill.innerText();
    await expectMoney(clinic, till, { Cash: 250 }, async () => {
      await pane.getByRole('button', { name: 'Add item' }).click();
      const dialog = desk.dialog(`Add item for ${dev.name}`);
      await dialog.getByRole('button', { name: 'Add other item' }).click();
      const item = dialog.getByRole('group', { name: 'Other item 1' });
      await item.getByLabel('Amount').fill('0');
      await dialog.getByRole('button', { name: 'Save bill, collect nothing' }).click();
      await expect(item.getByText('Write what it is.')).toBeVisible();
      await expect(item.getByText('Enter an amount above zero.')).toBeVisible();
      await item.getByRole('textbox', { name: 'Other item' }).fill('Dressing');
      await item.getByLabel('Amount').fill('250');
      await dialog.getByRole('button', { name: 'Collect ₹250' }).dblclick();
      await expect(amountOf(desk, 'Total')).toHaveText('₹750');
      await expect(amountOf(desk, 'Paid')).toHaveText('₹750');
      await expect(amountOf(desk, 'Balance due')).toHaveText('₹0');
    });
    await expect(bill).toHaveText(billNo);
    await expect(pane.getByRole('button', { name: /^Collect/ })).toHaveCount(0);
    const paper = await openPaper(desk);
    await expect(paper).toContainText(billNo);
    await expect(paper).toContainText('Dressing');
    await expect(paper).toContainText('₹750');
    await expect(paper.getByText(/^Paid by Cash/)).toHaveCount(2);
  });

  await clinic.job('ask a patient of today for a Google review', desk, async () => {
    await openDoctorDay(desk, doctor.name);
    const pane = await openVisit(desk, dev);
    const ask = pane.getByRole('button', { name: WORDS.askForReview });
    // Only where the owner has saved the link.
    await expect(ask).toHaveCount(details.reviewLink ? 1 : 0);
    const show = pane.getByRole('button', { name: WORDS.showReviewCode });
    await expect(show).toHaveCount(details.reviewLink ? 1 : 0);
    if (!details.reviewLink) return;
    const { to, text } = await whatsAppMessage(desk, ask);
    expect(to).toBe(`91${dev.phone}`);
    expect(text).toContain(details.reviewLink);
    expect(text, 'words that are not filled in').not.toMatch(/\{\w+\}/);
    await expect(pane.getByText(/^Review asked \d+:\d\d [ap]m/)).toBeVisible();
    await page.reload();
    await expect(pane.getByText(/^Review asked \d+:\d\d [ap]m$/)).toBeVisible();
    await expect(ask).toHaveCount(0);
    await show.click();
    const code = page.getByRole('dialog', { name: 'Scan to write a Google review' });
    await expect(code.getByRole('img')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(code).toBeHidden();
  });

  await clinic.job('print the list of a sitting', desk, async () => {
    // Two more patients: one still owes the fee, one does not come.
    const [owing, gone] = [newPerson(clinic, 'Owing'), newPerson(clinic, 'Gone')];
    for (const person of [owing, gone]) {
      await desk.start('New visit', 'New visit');
      await registerInForm(desk, person);
      await chooseDoctor(desk, doctor.name);
      await desk.button('Book only').click();
      await bookedVisit(desk);
    }
    await openDoctorDay(desk, doctor.name);
    const taken = await placesTaken(desk, doctor.name);
    await cancelVisit(desk, gone, 'Smoke: went home');
    await backToList(desk);
    expect(await placesTaken(desk, doctor.name)).toBe(taken - 1);
    await desk.follow(
      listOf(desk, doctor.name).getByRole('link', { name: 'Print list' }),
      'OPD list'
    );
    const paper = desk.main.getByRole('article');
    await expect(paper).toContainText(doctor.name);
    await expect(desk.row(bina.name)).toContainText('Paid');
    await expect(desk.row(owing.name)).toContainText('₹500 to pay');
    await expect(desk.row(gone.name)).toHaveCount(0);
    await pressPrint(desk);
    await openDoctorDay(desk, doctor.name);
    await cancelVisit(desk, owing, 'Smoke: went home');
  });

  await clinic.job('book a follow-up for tomorrow', desk, async () => {
    await desk.start('New visit', 'New visit');
    await pickPatient(desk, chitra);
    await chooseDoctor(desk, doctor.name);
    const book = desk.button(/^Book/).last();
    await book.click();
    await expect(
      desk.main.getByText(`${chitra.name} is already booked in this sitting, token`)
    ).toBeVisible();
    await page.getByLabel('Date').selectOption(inDays(1));
    await expect(page.getByRole('radio', { name: 'Follow-up ₹200' })).toBeChecked();
    await desk.button('Book only').click();
    await bookedVisit(desk);
    await openDoctorDay(desk, doctor.name, 1);
    await expect(desk.row(chitra.name)).toContainText('Follow-up');
    await expect(desk.row(chitra.name)).toContainText('Collect');
  });

  await clinic.job('the doctor is away, and back', desk, async () => {
    await openDoctorDay(desk, doctor.name, 1);
    await desk.button('Mark doctor away').click();
    await desk.button('Yes, doctor is away').click();
    await expect(desk.main.getByText('Doctor away', { exact: true })).toBeVisible();
    await expect(desk.main.getByText('1 patient is booked on this day.')).toBeVisible();
    const call = desk.main.getByRole('link', { name: `Call ${chitra.phone}` });
    await expect(call).toHaveAttribute('href', `tel:+91${chitra.phone}`);
    const elsewhere = await clinic.secondWindow(desk);
    await elsewhere.open('/opd/new', 'New visit');
    await chooseDoctor(elsewhere, doctor.name);
    const tomorrow = elsewhere.page.locator(`option[value="${inDays(1)}"]`);
    await expect(tomorrow).toBeDisabled();
    await elsewhere.page.close();
    await desk.button('Undo, doctor is here').click();
    await expect(desk.main.getByText('Doctor away', { exact: true })).toBeHidden();
    await expect(desk.row(chitra.name)).toContainText('Collect');
  });

  await clinic.job('move a visit to another day', desk, async () => {
    await openDoctorDay(desk, doctor.name, 1);
    const pane = await openVisit(desk, chitra);
    await desk.follow(pane.getByRole('link', { name: 'Move visit' }), 'Move visit');
    await page.getByLabel('Date').selectOption(inDays(2));
    await desk.button(/^Move/).last().click();
    await desk.arrive('Visit moved');
    await openDoctorDay(desk, doctor.name, 1);
    await expect(desk.row(chitra.name)).toContainText(/Moved to/);
    expect(await placesTaken(desk, doctor.name)).toBe(0);
    await openDoctorDay(desk, doctor.name, 2);
    await expect(desk.row(chitra.name)).toContainText('Collect');
    expect(await placesTaken(desk, doctor.name)).toBe(1);
  });

  await clinic.job('cancel a visit with a reason', desk, async () => {
    await openDoctorDay(desk, doctor.name, 2);
    const pane = await cancelVisit(desk, chitra, 'Smoke: cannot come');
    await expect(pane).toContainText('Smoke: cannot come');
    await backToList(desk);
    await expect(desk.row(chitra.name)).toContainText('Cancelled');
    expect(await placesTaken(desk, doctor.name)).toBe(0);
    // One with a bill is not the desk's to cancel.
    await openDoctorDay(desk, doctor.name);
    const paid = await openVisit(desk, bina);
    await paid.getByRole('button', { name: 'Cancel visit' }).click();
    await expect(
      page.getByText('This visit has a bill. Ask the owner to cancel the bill first.')
    ).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Go back' }).click();
  });

  const esha = newPerson(clinic, 'Esha');
  let eshaBill: Bill;
  await clinic.job('a bill without a visit, paid in part', desk, async () => {
    await desk.menu('OPD');
    await desk.follow(
      page.getByRole('link', { name: 'Bill without a visit' }),
      'OPD bill without a visit'
    );
    await registerInForm(desk, esha);
    await desk.main.getByRole('checkbox', { name: dressing.name }).check();
    await desk.main.getByLabel(`Quantity of ${dressing.name}`).fill('3');
    await expect(page.getByLabel('Amount received')).toHaveValue('360');
    await page.getByLabel('Amount received').fill('100');
    await expectMoney(clinic, till, { Cash: 100 }, async () => {
      await desk.button(/^Make bill/).dblclick();
      eshaBill = await newBill(desk, 'OPD');
    });
    await expect(desk.main.getByText('Part paid').first()).toBeVisible();
    await expect(amountOf(desk, 'Balance due')).toHaveText('₹260');
    await desk.open(`/patients/${idIn(await patientLink(desk, esha))}`, esha.name);
    await expect(desk.row(/^OPD\/|OPD\//)).toHaveCount(1);
  });

  await clinic.job('take a payment from Pending payments', desk, async () => {
    await desk.menu('Pending payments');
    const line = desk.row(eshaBill.no);
    await expect(line).toContainText('₹260');
    const before = await downloadCsv(desk);
    expect(before.name).toMatch(/^pending-payments-\d{4}-\d\d-\d\d\.csv$/);
    const owed = before.rows.find((cells) => cells.includes(eshaBill.no));
    expect(owed?.slice(-3).map(Number)).toEqual([360, 100, 260]);
    await line.getByRole('link', { name: esha.name }).click();
    const pane = page.getByRole('region', { name: `Bill ${eshaBill.no}` });
    await expect(pane).toBeVisible();
    await expectMoney(clinic, till, { Card: 200 }, () =>
      takeMoney(desk, 'Collect', { mode: 'Card', amount: 200 }, { isDouble: true })
    );
    await expect(amountOf(desk, 'Balance due')).toHaveText('₹60');
    await backToList(desk);
    await expect(line).toContainText('₹60');
  });

  await clinic.job('two tabs take the same payment', desk, async () => {
    const other = await clinic.secondWindow(desk);
    await expectMoney(clinic, till, { Cash: 60 }, async () => {
      for (const tab of [desk, other]) {
        await openBill(tab, eshaBill);
        await collectButton(tab).click();
        const dialog = collectWindow(tab);
        await dialog.getByRole('button', { name: 'Part payment or change' }).click();
        const amount = dialog.getByLabel('Amount received');
        await expect(amount).toHaveValue('60');
      }
      const save = (tab: Desk) =>
        collectWindow(tab).getByRole('button', { name: 'Collect ₹60' });
      await save(desk).click();
      await expect(collectWindow(desk)).toBeHidden();
      await save(other).click();
      const refusal = other.page
        .getByText('Amount is more than the balance due (₹0)')
        .filter({ visible: true });
      await expect(refusal, 'said once, at the amount').toHaveCount(1);
    });
    await openBill(desk, eshaBill);
    await expect(amountOf(desk, 'Balance due')).toHaveText('₹0');
    await expect(paymentsOnBill(desk).getByRole('row', { name: /RCP/ })).toHaveCount(3);
    await other.page.close();
    await desk.menu('Pending payments');
    await expect(desk.row(eshaBill.no)).toHaveCount(0);
  });

  let stay: string;
  let ipNo: string;
  await clinic.job('admit a patient, once for two clicks', desk, async () => {
    await admit(desk, asha, doctor.name);
    stay = new URL(page.url()).pathname;
    ipNo = await factOf(desk, 'Admission no.').innerText();
    await desk.menu('IPD', WORDS.ipdTitle);
    const admitted = page.getByRole('table', { name: WORDS.ipdTable });
    await expect(admitted.getByRole('row').filter({ hasText: asha.name })).toHaveCount(1);
    await expect(desk.row(asha.name)).toContainText('Smoke room 1');
    // Others may admit someone at this moment.
    await expect(async () => {
      await desk.open('/ipd', WORDS.ipdTitle);
      const listed = await admitted.locator('tbody').getByRole('row').count();
      expect(await homeNumber(till, 'Admitted now')).toBe(listed);
    }).toPass();
    // Admitted already: the patient's page leads to the stay.
    await desk.open(`/patients/${asha.id}`, asha.name);
    await desk.follow(page.getByRole('link', { name: 'Open IPD stay' }), asha.name);
    expect(new URL(page.url()).pathname).toBe(stay);
  });

  await clinic.job('charge a stay', desk, async () => {
    await desk.open(stay, asha.name);
    // The first day has nothing to repeat.
    await expect(desk.button(/^Repeat/)).toHaveCount(0);
    await expectMoney(clinic, till, {}, async () => {
      await chargeService(desk, room.name, { qty: '2' });
      await expect(amountOf(desk, 'Total so far')).toHaveText('₹3,000');
      await chargeService(desk, round.name, { doctor: doctor.name });
      await expect(amountOf(desk, 'Total so far')).toHaveText('₹3,700');
    });
    await expect(desk.main.getByText(doctor.name).first()).toBeVisible();
  });

  await clinic.job('two clicks on "Add" make one charge', desk, async () => {
    await desk.open(stay, asha.name);
    const total = rupeesIn(await amountOf(desk, 'Total so far').innerText());
    await chargeOther(desk, { name: 'Smoke ambulance', price: 800 }, { isDouble: true });
    await desk.open(stay, asha.name);
    await expect(desk.button(/^Remove/)).toHaveCount(3);
    await expect(amountOf(desk, 'Total so far')).toHaveText(inr(total + 800));
  });

  await clinic.job('take a charge off a stay', desk, async () => {
    await desk.open(stay, asha.name);
    // Whatever the job before left there, once or twice.
    const wrong = desk.main
      .locator('li, tr')
      .filter({ hasText: 'Smoke ambulance' })
      .filter({ has: desk.button(/^Remove/) });
    for (let left = await wrong.count(); left > 0; left--) {
      await wrong
        .first()
        .getByRole('button', { name: /^Remove/ })
        .click();
      const dialog = desk.dialog('Remove this charge?');
      await dialog.getByLabel('Reason').fill('Smoke: came by car');
      await dialog.getByRole('button', { name: 'Remove charge' }).click();
      await expect(dialog).toBeHidden();
      await expect(wrong).toHaveCount(left - 1);
    }
    await expect(desk.main.getByText(/^Removed by .*Smoke: came by car/)).toBeVisible();
    await expect(amountOf(desk, 'Total so far')).toHaveText('₹3,700');
  });

  await clinic.job('take a deposit and print its receipt', desk, async () => {
    await desk.open(stay, asha.name);
    await expectMoney(clinic, till, { Cash: 1000 }, () =>
      takeMoney(desk, 'Take deposit', { mode: 'Cash', amount: 1000 }, { isDouble: true })
    );
    await expect(amountOf(desk, 'Deposits')).toHaveText('₹1,000');
    await expect(amountOf(desk, 'To pay so far')).toHaveText('₹2,700');
    const deposits = page.getByRole('table', { name: 'Deposits and payments' });
    await desk.follow(deposits.getByRole('link').first(), 'Print receipt');
    const paper = desk.main.getByRole('article');
    await expect(paper.getByRole('heading')).toHaveText('Deposit receipt');
    await expect(paper).toContainText('One Thousand Rupees Only');
    await expect(paper).toContainText(asha.name);
    await pressPrint(desk, 'quarter');
  });

  await clinic.job('edit a stay', desk, async () => {
    await desk.open(stay, asha.name);
    await desk.button('Edit stay').click();
    const dialog = desk.dialog('Edit stay');
    await dialog.getByLabel('Room or bed').fill('Smoke room 2');
    await dialog.getByLabel('Attendant’s name').fill('Smoke Ravi');
    await dialog.getByLabel('Attendant’s phone').fill('9000000001');
    await dialog.getByRole('button', { name: /^Save/ }).click();
    await expect(dialog).toBeHidden();
    await expect(desk.main.getByText(/Smoke room 2/).first()).toBeVisible();
    await expect(desk.main.getByText(/Smoke Ravi/)).toBeVisible();
    await desk.menu('IPD', WORDS.ipdTitle);
    await expect(desk.row(asha.name)).toContainText('Smoke room 2');
  });

  let sale: Bill;
  let tests: Bill;
  await clinic.job('read the pharmacy and lab bills of a stay', desk, async () => {
    // Made by those two desks, for this stay.
    await pharmacy.start('New sale', 'New sale');
    await pickPatient(pharmacy, asha);
    await addToSale(pharmacy, medicine, 10);
    await expect(
      pharmacy.page.getByRole('checkbox', { name: /^Put on IPD account/ })
    ).toBeChecked();
    await pharmacy.main.getByRole('button', { name: /₹100/ }).click();
    sale = await newBill(pharmacy, 'PH');
    await lab.start('New lab bill', 'New lab bill');
    await pickPatient(lab, asha);
    await chooseTest(lab, bloodTest.name);
    await lab.button('Put ₹300 on IPD account').click();
    tests = await newBill(lab, 'LAB');

    await desk.open(stay, asha.name);
    await expect(amountOf(desk, 'Pharmacy and lab bills')).toHaveText('₹400');
    await expect(amountOf(desk, 'Total so far')).toHaveText('₹4,100');
    await expect(amountOf(desk, 'To pay so far')).toHaveText('₹3,100');
    const onAccount = page.getByRole('table', {
      name: 'Pharmacy and lab bills on this account',
    });
    for (const [bill, item] of [
      [sale, medicine],
      [tests, bloodTest.name],
    ] as const) {
      await desk.open(stay, asha.name);
      await desk.follow(
        onAccount.getByRole('link', { name: bill.no }),
        `Bill ${bill.no}`
      );
      await expect(desk.main).toContainText(item);
      await expect(desk.main.getByText('It is paid at discharge.')).toBeVisible();
      await expect(collectButton(desk)).toHaveCount(0);
    }
    for (const [menu, title, bill] of [
      ['Pharmacy', 'Pharmacy bills', sale],
      ['Lab', 'Lab bills', tests],
    ] as const) {
      await desk.menu(menu, title);
      await expect(desk.row(bill.no)).toContainText(asha.name);
    }
  });

  await clinic.job('print an interim bill', desk, async () => {
    await desk.open(stay, asha.name);
    await desk.follow(
      page.getByRole('link', { name: 'Print interim bill' }),
      'Interim bill'
    );
    const paper = desk.main.getByRole('article');
    await expect(paper).toContainText('This is not the final bill.');
    await expect(paper).toContainText('Total so far₹4,100');
    await expect(paper).toContainText(room.name);
    await expect(paper).not.toContainText('Smoke ambulance');
    await pressPrint(desk, 'quarter');
  });

  let finalBill: Bill;
  await clinic.job('discharge a patient with the final bill', desk, async () => {
    await desk.open(stay, asha.name);
    await desk.follow(
      desk.main.getByRole('link', { name: 'Discharge', exact: true }),
      `Discharge ${asha.name}`
    );
    await expect(
      page.getByRole('table', { name: 'Items on the final bill' })
    ).toContainText(room.name);
    const addDiscount = desk.button('Add discount');
    await addDiscount.click();
    await page.getByLabel('Discount (₹)').fill('100');
    await page.getByLabel('Reason for discount').fill('Smoke final discount');
    // 4,100 less 100, of which 1,000 is there already.
    await expect(page.getByLabel('Amount received')).toHaveValue('3000');
    await page.getByRole('radio', { name: 'UPI' }).check();
    await expectMoney(clinic, till, { UPI: 3000 }, async () => {
      await desk.button('Discharge and make final bill').dblclick();
      finalBill = await newBill(desk, 'IPD');
    });
    await expect(amountOf(desk, 'Paid')).toHaveText('₹4,000');
    await expect(amountOf(desk, 'Balance due')).toHaveText('₹0');
    const paper = await openPaper(desk);
    await expect(paper).toContainText('Four Thousand Rupees Only');
    for (const text of [room.name, round.name, sale.no, tests.no]) {
      await expect(paper).toContainText(text);
    }
    await pressPrint(desk, 'quarter');
    await desk.menu('IPD', WORDS.ipdTitle);
    const admitted = page.getByRole('table', { name: WORDS.ipdTable });
    const left = page.getByRole('table', { name: 'Recently discharged' });
    await expect(left.getByRole('row').filter({ hasText: asha.name })).toHaveCount(1);
    await expect(admitted.getByRole('row').filter({ hasText: asha.name })).toHaveCount(0);
  });

  await clinic.job('print the statement of a patient', desk, async () => {
    await desk.open(`/patients/${asha.id}`, asha.name);
    await desk.follow(page.getByRole('link', { name: 'Statement' }), 'Patient statement');
    const paper = desk.main.getByRole('article');
    // Each department has its own part; the discount is that of the stay.
    await expect(paper).toContainText(`OPD${inr(doctor.fee)}`);
    await expect(paper).toContainText('IPD₹3,600');
    await expect(paper).toContainText('Pharmacy₹100');
    await expect(paper).toContainText('Lab₹300');
    await expect(paper).toContainText(`All bills${inr(doctor.fee + 4000)}`);
    await expect(paper).toContainText(`Paid${inr(-(doctor.fee + 4000))}`);
    await expect(paper).toContainText('Total due₹0');
    await pressPrint(desk);
  });

  await clinic.job('a cancelled bill leaves every total', desk, async () => {
    const billsMade = await billedToday(till);
    // The owner gives the money back, so it is not missing from this desk's cash.
    await expectMoney(clinic, till, {}, () =>
      cancelBill(boss, ashaBill, 'Smoke: booked by mistake')
    );
    expect(await billedToday(till)).toEqual({
      ...billsMade,
      OPD: sum([billsMade.OPD!, -doctor.fee]),
      Total: sum([billsMade.Total!, -doctor.fee]),
    });
    const cancelled = till.page.getByRole('table', {
      name: 'Bills cancelled on this day',
    });
    await expect(cancelled.getByRole('row').filter({ hasText: ashaBill.no })).toHaveCount(
      1
    );
    // Only now can the desk take the visit off the list.
    await openDoctorDay(desk, doctor.name);
    await cancelVisit(desk, asha, 'Smoke: booked by mistake');
    await desk.open(`/statement/${asha.id}`, 'Patient statement');
    const paper = desk.main.getByRole('article');
    await expect(paper).toContainText('All bills₹4,000');
    await expect(paper).toContainText('Total due₹0');
    await openBill(desk, ashaBill);
    await expect(desk.main.getByText(/^Cancelled on/)).toContainText('by mistake');
    const print = await openPaper(desk);
    await expect(print).toContainText('This bill was cancelled on');
  });

  await clinic.job('the audit log says who made and took what', boss, async () => {
    await boss.open('/reports/audit', 'Audit log');
    const sentences = [
      `Opened the welcome message for patient ${asha.uhid} in WhatsApp`,
      `Made bill ${eshaBill.no} of ₹360, ₹100 paid`,
      'Took ₹200 (Card), receipt RCP/',
      `Admitted a patient, admission ${ipNo}`,
      `Added the charge ${room.name} to admission ${ipNo}`,
      'Took a deposit of ₹1,000 (Cash), receipt RCP/',
      `Made bill ${finalBill.no} of ₹4,000`,
      `Discharged the patient of admission ${ipNo}`,
    ];
    await expectInAudit(boss, sentences, await nameOf(desk));
    await boss.open('/reports/audit', 'Audit log');
    await expectInAudit(boss, [`Made bill ${sale.no} of ₹100`], await nameOf(pharmacy));
  });

  await clinic.job('count the cash of the day', desk, async () => {
    await countCash(desk);
    await pressPrint(desk);
  });

  await clinic.job('the file of the own day-end collection', desk, () =>
    checkDayEndFile(desk)
  );

  await clinic.job('look at yesterday', desk, async () => {
    await desk.menu('My collection');
    await page.getByRole('link', { name: 'Yesterday' }).click();
    await expect(desk.main.getByText(formatDay(inDays(-1))).first()).toBeVisible();
    await expect(page.getByText(clinic.tag)).toHaveCount(0);
    await readDayEnd(desk);
  });

  await clinic.job('sign out, and "back" shows nothing', desk, () =>
    signOutForGood(clinic, 'front_desk', `/patients/${asha.id}`, asha.name)
  );
});

test('pharmacy', async ({ clinic }) => {
  const desk = await clinic.desk('pharmacy');
  const till = await clinic.secondWindow(desk);
  const boss = await clinic.desk('owner');
  const counter = await clinic.desk('front_desk');
  const { page } = desk;
  const medicine = clinic.name('tablet');
  const patient = newPerson(clinic, 'Pooja');
  // The older batch has a price with paise, the newer one costs more.
  const older = {
    no: 'SMOKE1',
    mfg: monthsAhead(-20),
    expiry: monthsAhead(1),
    mrp: 99.5,
  };
  const newer = {
    no: 'SMOKE2',
    mfg: monthsAhead(-3),
    expiry: monthsAhead(18),
    mrp: 120,
  };

  await clinic.job('add a medicine with its first stock, once', desk, async () => {
    const batch = { ...older, mfg: monthsAhead(1), packs: 1 };
    const dialog = await fillMedicine(desk, medicine, { lowStockAt: 20, batch });
    await dialog.getByRole('button', { name: 'Add medicine' }).click();
    const mfgDate = dialog.getByLabel('Mfg. date');
    await expect(mfgDate).toHaveAccessibleDescription(
      'The manufacturing date is in the future.'
    );
    await mfgDate.fill(older.mfg);
    await saveMedicine(desk, medicine);
    const row = await findMedicine(desk, medicine);
    await expect(row).toHaveCount(1);
    for (const text of [
      ...[older.no, older.mfg, older.expiry, '₹99.50 for 10'],
      ...['10 tablets', 'Running low'],
    ]) {
      await expect(row).toContainText(text);
    }
    await desk.menu('Pharmacy', WORDS.pharmacyTitle);
    const low = page.getByRole('table', { name: 'Medicines running low' });
    await expect(low.getByRole('row').filter({ hasText: medicine })).toHaveCount(1);
  });

  await clinic.job('take in a delivery, once for two clicks', desk, async () => {
    await openMedicine(desk, medicine);
    await desk.follow(
      page.getByRole('link', { name: WORDS.addStockLink }),
      WORDS.stockInTitle
    );
    const row = page.getByRole('group', { name: medicine });
    await row.getByLabel('Expiry').fill('13/2031');
    await desk.button('Add stock').click();
    await expect(row.getByLabel('Expiry')).toHaveAttribute('aria-invalid', 'true');
    await expect(row.getByLabel('Mfg. date')).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('Supplier').fill(clinic.name('Supplier'));
    // More of the batch that is there, and a new one.
    await receiveStock(desk, medicine, [
      { ...older, packs: 2 },
      { ...newer, packs: 10 },
    ]);
    const added = page.getByRole('table', { name: 'Added to stock' });
    await expect(added.getByRole('row').filter({ hasText: medicine })).toHaveCount(2);
    await expectStock(desk, medicine, { tablets: 130, batches: 2 });
    const rows = desk.row(medicine);
    await expect(rows.nth(0)).toContainText(older.no);
    for (const text of [newer.no, newer.mfg, newer.expiry, '₹120 for 10']) {
      await expect(rows.nth(1)).toContainText(text);
    }
  });

  await clinic.job('correct the manufacturing date of a batch', desk, async () => {
    await openMedicine(desk, medicine);
    await desk.button(`${newer.mfg}, manufacturing date of batch ${newer.no}`).click();
    const dialog = desk.dialog(`Manufacturing date of batch ${newer.no}`);
    await dialog.getByLabel('Mfg. date').fill(monthsAhead(-4));
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(desk.row(newer.no)).toContainText(monthsAhead(-4));
  });

  await clinic.job('see what expires soon and what runs low', desk, async () => {
    await desk.menu('Pharmacy', WORDS.pharmacyTitle);
    const low = page.getByRole('table', { name: 'Medicines running low' });
    const expiring = page.getByRole('table', { name: /^Batches that expire/ });
    await expect(expiring.getByRole('row').filter({ hasText: medicine })).toHaveCount(1);
    await expect(expiring.getByRole('row').filter({ hasText: medicine })).toContainText(
      'SMOKE1'
    );
    await expect(low.getByRole('row').filter({ hasText: medicine })).toHaveCount(0);
    // The numbers on Home are the lengths of these lists.
    await expect(async () => {
      await desk.open('/pharmacy', WORDS.pharmacyTitle);
      for (const [number, table] of [
        ['Medicines running low', low],
        ['Expired or expiring', expiring],
      ] as const) {
        const listed = await table.locator('tbody').getByRole('row').count();
        expect(await homeNumber(till, number), number).toBe(listed);
      }
    }).toPass();
  });

  let stripSale: Bill;
  await clinic.job('sell by the strip', desk, async () => {
    await desk.start('New sale', 'New sale');
    await registerInForm(desk, patient);
    await page.getByRole('combobox', { name: WORDS.medicineBox }).fill(medicine);
    await page.getByRole('option', { name: medicine }).click();
    const quantity = page.getByLabel(`Quantity of ${medicine}`);
    const pack = desk.button(`+1 pack of ${medicine}`);
    const [before] = [Number(await quantity.inputValue())];
    await pack.click();
    await pack.click();
    await expect(quantity).toHaveValue(String(before + 20));
    // Two strips and no loose tablet.
    await quantity.fill('20');
    await expectMoney(clinic, till, { Cash: 199 }, async () => {
      await desk.button('Make bill for ₹199').dblclick();
      stripSale = await newBill(desk, 'PH');
    });
    await expect(desk.main).toContainText('SMOKE1');
    const paper = await openPaper(desk);
    await expect(paper).toContainText('One Hundred Ninety Nine Rupees Only');
    await pressPrint(desk);
    await expectStock(desk, medicine, { tablets: 110, batches: 2 });
    await desk.open('/pharmacy/bills', 'Pharmacy bills');
    await expect(desk.row(patient.name)).toHaveCount(1);
    await expect(desk.row(stripSale.no)).toContainText('₹199');
  });

  await clinic.job('sell single tablets of two batches', desk, async () => {
    await desk.start('New sale', 'New sale');
    await pickPatient(desk, patient);
    await addToSale(desk, medicine, 111);
    await expect(desk.main.getByText('Only 110 tablets in stock.')).toBeVisible();
    // Ten at 9.95 from the batch that expires first, three at 12.00 from the other.
    await page.getByLabel(`Quantity of ${medicine}`).fill('13');
    await page.getByRole('radio', { name: 'UPI' }).check();
    let sale: Bill;
    await expectMoney(clinic, till, { UPI: 136 }, async () => {
      await desk.button('Make bill for ₹136').click();
      sale = await newBill(desk, 'PH');
    });
    await openBill(desk, sale!);
    await expect(desk.row('SMOKE1')).toContainText('₹99.50');
    await expect(desk.row('SMOKE2')).toContainText('₹36');
    await expect(desk.main).toContainText('₹0.50');
    await expect(amountOf(desk, 'Balance due')).toHaveText('₹0');
    await expectStock(desk, medicine, { tablets: 97, batches: 1 });
  });

  await clinic.job('edit a medicine', desk, async () => {
    await openMedicine(desk, medicine);
    await desk.button('Edit medicine').click();
    const dialog = desk.dialog('Edit medicine');
    await dialog.getByRole('checkbox', { name: /^Schedule H1/ }).check();
    await dialog.getByLabel('Running low at').fill('500');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toBeHidden();
    await expect(desk.main.getByText('Schedule H1').first()).toBeVisible();
    await desk.menu('Pharmacy', WORDS.pharmacyTitle);
    const low = page.getByRole('table', { name: 'Medicines running low' });
    await expect(low.getByRole('row').filter({ hasText: medicine })).toContainText('97');
  });

  let h1Sale: Bill;
  await clinic.job('sell a Schedule H1 medicine', desk, async () => {
    await desk.start('New sale', 'New sale');
    await pickPatient(desk, patient);
    await addToSale(desk, medicine, 5);
    await desk.button('Make bill for ₹60').click();
    const prescriber = page.getByLabel('Prescribed by');
    await expect(prescriber).toHaveAttribute('aria-invalid', 'true');
    await prescriber.selectOption('Another doctor');
    await page
      .getByLabel("Doctor's name and address")
      .fill('Dr Smoke Outside, 12 Smoke Road');
    await expectMoney(clinic, till, { Cash: 60 }, async () => {
      await desk.button('Make bill for ₹60').click();
      h1Sale = await newBill(desk, 'PH');
    });
    await expect(desk.main).toContainText('Dr Smoke Outside');
    await expectStock(desk, medicine, { tablets: 92, batches: 1 });
  });

  await clinic.job('print the Schedule H1 register', desk, async () => {
    await desk.open('/pharmacy/h1-register', 'Schedule H1 register');
    const line = desk.row(h1Sale.no);
    await expect(line).toHaveCount(1);
    for (const text of [
      ...[patient.name, 'Dr Smoke Outside', medicine],
      ...['Batch SMOKE2', '5 tablets'],
    ]) {
      await expect(line).toContainText(text);
    }
    // What was sold before the medicine was on Schedule H1 is not in it.
    await expect(desk.row(medicine)).toHaveCount(1);
    await pressPrint(desk);
  });

  await clinic.job('sell to an admitted patient', desk, async () => {
    const admitted = newPerson(clinic, 'Admitted');
    const doctor = { name: clinic.name('Dr'), fee: 500, followUpFee: 200, share: '50' };
    await addDoctor(boss, doctor);
    await register(counter, admitted);
    await admit(counter, admitted, doctor.name);
    const stay = new URL(counter.page.url()).pathname;
    // The pharmacy finds them in its own list, without their money.
    await desk.menu('IPD', WORDS.ipdTitle);
    await expect(desk.row(admitted.name)).toHaveCount(1);
    await expect(desk.main).not.toContainText('₹');

    await desk.start('New sale', 'New sale');
    await pickPatient(desk, admitted);
    await addToSale(desk, medicine, 10);
    await page.getByLabel('Prescribed by').selectOption({ label: doctor.name });
    // By itself, as in the lab. It can also be paid at once.
    const onAccount = page.getByRole('checkbox', { name: /^Put on IPD account/ });
    await expect(onAccount).toBeChecked();
    await onAccount.uncheck();
    await expect(page.getByLabel('Amount received')).toHaveValue('120');
    await onAccount.check();
    let sale: Bill;
    await expectMoney(clinic, till, {}, async () => {
      await desk.main.getByRole('button', { name: /₹120/ }).click();
      sale = await newBill(desk, 'PH');
    });
    await openBill(desk, sale!);
    await expect(desk.main.getByText('It is paid at discharge.')).toBeVisible();
    await expect(collectButton(desk)).toHaveCount(0);
    await counter.open(stay, admitted.name);
    await expect(amountOf(counter, 'Total so far')).toHaveText('₹120');
    await expectStock(desk, medicine, { tablets: 82, batches: 1 });
  });

  await clinic.job('correct the stock', desk, async () => {
    await openMedicine(desk, medicine);
    // 100 came in the second batch; 3, 5 and 10 were sold.
    const correct = desk.row('SMOKE2').getByRole('button', { name: WORDS.correctStock });
    await correct.click();
    const dialog = desk.dialog(WORDS.correctStockWindow);
    await dialog.getByLabel('How many').fill('83');
    await dialog.getByLabel('Reason').fill('Smoke: fell down');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText(/This batch has only 82/).first()).toBeVisible();
    await dialog.getByLabel('How many').fill('4');
    await dialog.getByRole('button', { name: 'Save' }).dblclick();
    await expect(dialog).toBeHidden();
    await expect(desk.main.getByText('78 tablets in stock')).toBeVisible();
    await correct.click();
    await dialog.getByRole('radio', { name: 'Put in' }).check();
    await dialog.getByLabel('How many').fill('1');
    await dialog.getByLabel('Reason').fill('Smoke: found one');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expectStock(desk, medicine, { tablets: 79, batches: 1 });
  });

  await clinic.job('a cancelled sale brings its tablets back', desk, async () => {
    const billsMade = await billedToday(till);
    await cancelBill(boss, stripSale, 'Smoke: wrong medicine');
    expect(await billedToday(till)).toEqual({
      ...billsMade,
      Pharmacy: sum([billsMade.Pharmacy!, -199]),
      Total: sum([billsMade.Total!, -199]),
    });
    await expectStock(desk, medicine, { tablets: 99, batches: 2 });
    await openMedicine(desk, medicine);
    await expect(desk.row('SMOKE1')).toContainText('20 tablets');
    await desk.open('/pharmacy/bills', 'Pharmacy bills');
    await expect(desk.row(stripSale.no)).toContainText('Cancelled');
  });

  await clinic.job('find an old bill', desk, async () => {
    await desk.menu('Pharmacy', WORDS.pharmacyTitle);
    const tabs = desk.main.getByRole('navigation', { name: 'Pharmacy' });
    await desk.follow(tabs.getByRole('link', { name: 'Bills' }), 'Pharmacy bills');
    await desk.follow(
      desk.row(h1Sale.no).getByRole('link', { name: h1Sale.no }),
      `Bill ${h1Sale.no}`
    );
    await expect(desk.button('Cancel bill')).toHaveCount(0);
    await expect(desk.button('Refund money')).toHaveCount(0);
  });

  await clinic.job('count the cash of the day', desk, async () => {
    await countCash(desk);
    await pressPrint(desk);
  });

  await clinic.job('the file of the own day-end collection', desk, () =>
    checkDayEndFile(desk)
  );

  await clinic.job('a medicine that is no longer sold', desk, async () => {
    await openMedicine(desk, medicine);
    await takeOffSale(desk);
    await desk.start('New sale', 'New sale');
    await page.getByRole('combobox', { name: WORDS.medicineBox }).fill(medicine);
    await desk.isQuiet();
    await expect(page.getByRole('option', { name: medicine })).toHaveCount(0);
    await desk.open('/pharmacy', WORDS.pharmacyTitle);
    await expect(desk.row(medicine)).toHaveCount(0);
  });

  await clinic.job('sign out, and "back" shows nothing', desk, () =>
    signOutForGood(clinic, 'pharmacy', h1Sale.address, `Bill ${h1Sale.no}`)
  );
});

test('lab', async ({ clinic }) => {
  const desk = await clinic.desk('lab');
  const till = await clinic.secondWindow(desk);
  const boss = await clinic.desk('owner');
  const counter = await clinic.desk('front_desk');
  const { page } = desk;
  const blood = { name: clinic.name('blood test'), price: 300 };
  const urine = { name: clinic.name('urine test'), price: 450 };
  const doctor = { name: clinic.name('Dr'), fee: 500, followUpFee: 200, share: '50' };
  await clinic.job('the owner prepares', boss, async () => {
    await addDoctor(boss, doctor);
    await addService(boss, 'lab', blood);
    await addService(boss, 'lab', urine);
  });

  const patient = newPerson(clinic, 'Lata');
  let bill: Bill;
  await clinic.job('a lab bill with a referring doctor', desk, async () => {
    const waiting = await homeNumber(till, 'Samples to take');
    await desk.start('New lab bill', 'New lab bill');
    await registerInForm(desk, patient);
    await chooseTest(desk, blood.name);
    await chooseTest(desk, urine.name);
    await expect(
      page.getByRole('list', { name: 'Chosen tests' }).getByRole('listitem')
    ).toHaveCount(2);
    await page.getByLabel('Referred by').selectOption('Another doctor');
    await page.getByLabel("Doctor's name").fill('Dr Smoke Outside');
    await expect(page.getByLabel('Amount received')).toHaveValue('750');
    await page.getByLabel('Amount received').fill('500');
    await expectMoney(clinic, till, { Cash: 500 }, async () => {
      await desk.button(/^Make bill/).dblclick();
      bill = await newBill(desk, 'LAB');
    });
    await expect(desk.main.getByText('Dr Smoke Outside')).toBeVisible();
    await expect(amountOf(desk, 'Balance due')).toHaveText('₹250');
    await desk.menu('Lab');
    await expect(desk.row(patient.name)).toHaveCount(1);
    await expect(desk.row(patient.name)).toContainText('Waiting for sample');
    await expect(desk.row(patient.name)).toContainText('Part paid');
    await expect(desk.row(patient.name)).toContainText('₹250 to pay');
    await expect(desk.row(patient.name)).toContainText('Referred by Dr Smoke Outside');
    expect(await homeNumber(till, 'Samples to take')).toBeGreaterThan(waiting);
  });

  await clinic.job('take the rest of the money', desk, async () => {
    await openBill(desk, bill);
    await expectMoney(clinic, till, { UPI: 250 }, () =>
      takeMoney(desk, 'Collect', { mode: 'UPI', amount: 250 }, { isDouble: true })
    );
    await expect(amountOf(desk, 'Balance due')).toHaveText('₹0');
    const paper = await openPaper(desk);
    await expect(paper).toContainText('Seven Hundred Fifty Rupees Only');
    await expect(paper).toContainText('Dr Smoke Outside');
    await pressPrint(desk);
    await desk.menu('Lab');
    await expect(desk.row(patient.name)).toHaveCount(1);
    await expect(desk.row(patient.name)).not.toContainText('to pay');
  });

  const admitted = newPerson(clinic, 'Admitted');
  let wardBill: Bill;
  await clinic.job('a lab bill for an admitted patient', desk, async () => {
    await register(counter, admitted);
    await admit(counter, admitted, doctor.name);
    const stay = new URL(counter.page.url()).pathname;
    await desk.start('New lab bill', 'New lab bill');
    await pickPatient(desk, admitted);
    await chooseTest(desk, blood.name);
    // It can also be paid at once.
    await page.getByRole('radio', { name: /^Pay now/ }).check();
    await expect(page.getByLabel('Amount received')).toHaveValue('300');
    await page.getByRole('radio', { name: /^Put on IPD account/ }).check();
    await expectMoney(clinic, till, {}, async () => {
      await desk.button('Put ₹300 on IPD account').click();
      wardBill = await newBill(desk, 'LAB');
    });
    await expect(desk.main.getByText('It is paid at discharge.')).toBeVisible();
    await counter.open(stay, admitted.name);
    await expect(amountOf(counter, 'Total so far')).toHaveText('₹300');
    // Not paid yet, but nobody has to ask this patient for money.
    await desk.menu('Lab');
    await expect(desk.row(admitted.name)).toHaveCount(1);
    await expect(desk.row(admitted.name)).not.toContainText('to pay');
  });

  await clinic.job('take the sample', desk, async () => {
    await desk.menu('Lab');
    await desk.button(`Mark sample taken, ${patient.name}`).dblclick();
    await expect(page.getByText(`Sample taken for ${patient.name}.`)).toBeVisible();
    // Two clicks are one step.
    await expect(desk.row(patient.name)).toContainText('Waiting for report');
    await desk.open('/lab', 'Lab');
    await expect(desk.row(patient.name)).toContainText('Waiting for report');
    await expect(desk.row(admitted.name)).toContainText('Waiting for sample');
  });

  await clinic.job('the numbers on Home are those of the list', desk, async () => {
    const jobs = page.getByRole('table', { name: /^Lab bills waiting/ });
    await expect(async () => {
      await desk.open('/lab', 'Lab');
      for (const [number, status] of [
        ['Samples to take', 'Waiting for sample'],
        ['Reports to finish', 'Waiting for report'],
      ] as const) {
        const rows = jobs.getByRole('row').filter({ hasText: status });
        expect(await homeNumber(till, number), number).toBe(await rows.count());
      }
    }).toPass();
  });

  await clinic.job('finish the report', desk, async () => {
    await desk.menu('Lab');
    await desk.button(`Mark report ready, ${patient.name}`).click();
    await expect(page.getByText(`Report ready for ${patient.name}.`)).toBeVisible();
    await expect(desk.row(patient.name)).toHaveCount(0);
    await desk.button(`Mark sample taken, ${admitted.name}`).click();
    await expect(page.getByText(`Sample taken for ${admitted.name}.`)).toBeVisible();
    await desk.button(`Mark report ready, ${admitted.name}`).click();
    await expect(desk.row(admitted.name)).toHaveCount(0);
  });

  await clinic.job('find an old bill', desk, async () => {
    await desk.menu('Lab');
    const tabs = desk.main.getByRole('navigation', { name: 'Lab' });
    await desk.follow(tabs.getByRole('link', { name: 'Lab bills' }), 'Lab bills');
    await expect(desk.row(bill.no)).toContainText('Report ready');
    await expect(desk.row(bill.no)).toContainText('₹750');
    await expect(desk.row(wardBill.no)).toContainText('₹300');
    await desk.follow(
      desk.row(bill.no).getByRole('link', { name: bill.no }),
      `Bill ${bill.no}`
    );
  });

  await clinic.job('count the cash of the day', desk, async () => {
    await countCash(desk);
    await pressPrint(desk);
  });

  await clinic.job('the file of the own day-end collection', desk, () =>
    checkDayEndFile(desk)
  );

  await clinic.job('sign out, and "back" shows nothing', desk, () =>
    signOutForGood(clinic, 'lab', bill.address, `Bill ${bill.no}`)
  );
});

test('owner', async ({ clinic }) => {
  const boss = await clinic.desk('owner');
  const till = await clinic.secondWindow(boss);
  const { page } = boss;
  const doctor = { name: clinic.name('Dr'), fee: 500, followUpFee: 200, share: '62.5' };
  const dressing = { name: clinic.name('dressing'), price: 120 };
  const isDemo = await isPublicDemo(boss);

  await clinic.job('the numbers on Home are those of the lists', boss, async () => {
    // Read one after the other, so somebody's payment in between means again.
    await expect(async () => {
      const home = await homeNumber(boss, 'Collected today');
      const departments = await boss.main
        .locator('[data-card]', { hasText: /^Where today.s money came from/ })
        .getByRole('listitem')
        .allInnerTexts();
      const entry = (await openMenu(page)).getByRole('link', { name: /^Pending pay/ });
      const owing = /\d+/.exec(await entry.innerText())?.[0] ?? '0';
      const admitted = await homeNumber(boss, 'Admitted now');
      const visits = await homeNumber(boss, 'OPD visits today');

      await boss.open('/reports/day-end', 'Day-end collection');
      expect((await readDayEnd(boss)).totals.Total, 'day-end').toBe(home);
      expect(sum(departments.map(rupeesIn)), 'by department').toBe(home);
      await boss.open('/dues', 'Pending payments');
      const balances = await boss.main
        .locator('tbody td[data-label="Balance"]')
        .allInnerTexts();
      expect(balances.length, 'pending').toBe(Number(owing));
      await boss.open('/ipd', WORDS.ipdTitle);
      const stays = page.getByRole('table', { name: WORDS.ipdTable });
      expect(await stays.locator('tbody').getByRole('row').count()).toBe(admitted);
      expect(await visitsToday(boss)).toBe(visits);
    }).toPass({ timeout: 120_000 });
  });

  await clinic.job('add a doctor with sittings', boss, async () => {
    await addDoctor(boss, doctor);
    const address = page.url();
    const sittings = boss.main.getByRole('listitem');
    // A sitting that ends before it starts, or lies in another one, is refused.
    await boss.button('Add sitting').click();
    await page.getByRole('checkbox', { name: 'Monday' }).check();
    await page.getByLabel('From', { exact: true }).fill('10:00');
    await page.getByLabel('To', { exact: true }).fill('09:00');
    await boss.button('Save sitting').click();
    await expect(page.getByLabel('To', { exact: true })).toHaveAccessibleDescription(
      'The end must be later than the start.'
    );
    await page.getByLabel('To', { exact: true }).fill('11:00');
    await boss.button('Save sitting').click();
    await expect(page.getByLabel('From', { exact: true })).toHaveAccessibleDescription(
      /^This overlaps the Monday sitting/
    );
    await boss.button('Go back').click();
    await boss.button(/^Change Sunday/).click();
    await page.getByLabel('Most patients').fill('45');
    await boss.button('Save sitting').click();
    await expect(sittings.filter({ hasText: 'Sunday' })).toContainText('45 patients');
    await expect(sittings).toHaveCount(7);

    await boss.open('/settings/doctors', 'Doctors');
    await expect(boss.row(doctor.name)).toHaveCount(1);
    await expect(boss.row(doctor.name)).toContainText('62.5%');
    await boss.follow(page.getByRole('link', { name: doctor.name }), doctor.name);
    expect(page.url()).toBe(address);
  });

  await clinic.job('change the price list', boss, async () => {
    const name = page.getByLabel('Name', { exact: true });
    await addService(boss, 'opd', { ...dressing, price: 90 });
    await name.fill(dressing.name.toUpperCase());
    await page.getByLabel('Price (₹)').fill('1');
    await page.getByLabel('Price (₹)').press('Enter');
    await expect(name).toHaveAccessibleDescription('This is already on the list.');
    await boss.button(`Change ${dressing.name}`).click();
    const form = boss.main.getByRole('listitem').filter({ hasText: 'Go back' });
    await form.getByLabel('Price (₹)').fill(String(dressing.price));
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(serviceLine(boss, dressing.name)).toContainText('₹120');
    // The other two lists do not have it.
    for (const tab of ['IPD', 'Lab tests']) {
      const lists = page.getByRole('navigation', { name: 'Price list', exact: true });
      await lists.getByRole('link', { name: tab }).click();
      await expect(lists.locator('[aria-current=page]')).toHaveText(tab);
      await boss.inspect();
      await expect(serviceLine(boss, dressing.name)).toHaveCount(0);
    }
  });

  const [first, second] = [newPerson(clinic, 'Uma'), newPerson(clinic, 'Vijay')];
  let firstBill: Bill;
  let secondBill: Bill;
  await clinic.job('book two visits at the desk', boss, async () => {
    await expectMoney(clinic, till, { Cash: 620 + 500 }, async () => {
      firstBill = await paidVisit(boss, first, doctor, async () => {
        await boss.button('Add item or discount').click();
        const extras = boss.dialog('Add item or discount');
        await extras.getByRole('checkbox', { name: dressing.name }).check();
        await extras.getByRole('button', { name: 'Done' }).click();
        await expect(page.getByLabel('Amount received')).toHaveValue('620');
      });
      secondBill = await paidVisit(boss, second, doctor);
    });
  });

  await clinic.job('see the share of a doctor', boss, async () => {
    await openShares(boss);
    // The dressing is nobody's work, so it is not in here.
    await expectShare(boss, doctor, { items: 2, billed: 1000, share: 625 });
  });

  await clinic.job('cancel a bill', boss, async () => {
    const pending = await billedToday(till);
    await expectMoney(clinic, till, { Cash: -500 }, () =>
      cancelBill(boss, secondBill, 'Smoke: made twice')
    );
    await expect(boss.main.getByText(/^Cancelled on/)).toContainText('Smoke: made twice');
    expect(await billedToday(till)).toEqual({
      ...pending,
      OPD: sum([pending.OPD!, -500]),
      Total: sum([pending.Total!, -500]),
    });
    const cancelled = till.page.getByRole('table', {
      name: 'Bills cancelled on this day',
    });
    const line = cancelled.getByRole('row').filter({ hasText: secondBill.no });
    await expect(line).toContainText('Smoke: made twice');
    await openShares(boss);
    await expectShare(boss, doctor, { items: 1, billed: 500, share: 312.5 });
    await openDoctorDay(boss, doctor.name);
    await expect(boss.row(second.name)).toContainText('Collect');
    await cancelVisit(boss, second, 'Smoke: made twice');
  });

  let voucher: string;
  await clinic.job('refund money', boss, async () => {
    await openBill(boss, firstBill);
    await boss.button('Refund money').click();
    const dialog = boss.dialog('Refund money');
    await dialog.getByLabel('Amount given back').fill('621');
    await dialog.getByLabel('Reason').fill('Smoke: no dressing');
    await dialog.getByRole('button', { name: 'Refund money' }).click();
    await expect(dialog.getByLabel('Amount given back')).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    await expectMoney(clinic, till, { Cash: -120 }, async () => {
      await dialog.getByLabel('Amount given back').fill('120');
      await dialog.getByRole('button', { name: 'Refund money' }).dblclick();
      await expect(dialog).toBeHidden();
    });
    await expect(amountOf(boss, 'Balance due')).toHaveText('₹120');
    const refunds = paymentsOnBill(boss)
      .getByRole('row')
      .filter({ hasText: inr(-120) });
    await expect(refunds).toHaveCount(1);
    voucher = await receiptNo(refunds);
    await boss.follow(refunds.getByRole('link').first(), 'Print receipt');
    const paper = boss.main.getByRole('article');
    await expect(paper).toContainText('Refund voucher');
    await expect(paper).toContainText('One Hundred Twenty Rupees Only');
    await pressPrint(boss);
    // What is open again is waited for.
    await boss.open('/dues', 'Pending payments');
    await expect(boss.row(firstBill.no)).toContainText('₹120');
  });

  let receipt: string;
  await clinic.job('correct the mode of a payment', boss, async () => {
    await openBill(boss, firstBill);
    const payment = paymentsOnBill(boss).getByRole('row').filter({ hasText: '₹620' });
    receipt = await receiptNo(payment);
    await payment.getByRole('button', { name: WORDS.changeMode }).click();
    const dialog = boss.dialog(WORDS.changeModeWindow);
    await dialog.getByRole('radio', { name: 'UPI' }).check();
    await dialog.getByLabel('Reason').fill('Smoke: paid by phone');
    await expectMoney(clinic, till, { Cash: -620, UPI: 620 }, async () => {
      await dialog.getByRole('button', { name: 'Save' }).dblclick();
      await expect(dialog).toBeHidden();
    });
    await expect(paymentsOnBill(boss)).toContainText('Changed from Cash');
    const paper = await openPaper(boss);
    await expect(paper).toContainText('UPI');
  });

  await clinic.job('take the money again after a refund', boss, async () => {
    await openBill(boss, firstBill);
    await expectMoney(clinic, till, { Cash: 120 }, () =>
      takeMoney(boss, 'Collect', { mode: 'Cash', amount: 120 })
    );
    await expect(amountOf(boss, 'Balance due')).toHaveText('₹0');
    await boss.open('/dues', 'Pending payments');
    await expect(boss.row(firstBill.no)).toHaveCount(0);
  });

  await clinic.job('the day-end collection and its file', boss, async () => {
    const { payments } = await dayEnd(boss);
    const own = payments.filter(({ patient }) => patient.includes(clinic.tag));
    // 620 and 500 were taken, 500 and 120 given back, and 120 taken again.
    expect(sum(own.map(({ amount }) => amount))).toBe(620);
    await checkDayEndFile(boss);
    // Of the day on screen: `dayEnd` adds yesterday when the run began before midnight.
    const { totals } = await readDayEnd(boss);
    await page.getByLabel('Cash counted').fill(String(Math.max(totals.Cash, 0)));
    if (totals.Cash >= 0) {
      await expect(boss.main.getByText('Matches', { exact: true })).toBeVisible();
    }
    await pressPrint(boss);
  });

  await clinic.job('the file of the shares of the doctors', boss, async () => {
    await openShares(boss);
    const { name, rows } = await downloadCsv(boss);
    expect(name).toMatch(/\.csv$/);
    const line = rows.find((cells) => cells.includes(doctor.name));
    expect(line?.slice(-4).map(Number)).toEqual([1, 500, 312.5, 187.5]);
    const [header, ...lines] = rows;
    const [total] = lines.splice(-1);
    for (const column of header!.keys()) {
      if (column < 3) continue;
      const added = sum(lines.map((cells) => Number(cells[column])));
      expect(added, header![column]).toBe(Number(total![column]));
    }
  });

  await clinic.job('wrong details of the clinic are not saved', boss, async () => {
    // Right ones are not tried: they would change what the clinic has written there.
    const gst = page.getByLabel('Pharmacy GST number');
    const review = page.getByLabel('Google review link');
    for (const [box, wrong, problem] of [
      [gst, '27AAPFU0939F1Z', /A GST number has 15 letters/],
      [review, 'www.example.com', /Enter a link that starts with https:\/\//],
    ] as const) {
      await boss.menu('Settings', 'Clinic details');
      const before = await box.inputValue();
      await box.fill(wrong);
      await boss.button('Save clinic details').click();
      if (isDemo) await expect(page.getByText(WORDS.switchedOff)).toBeVisible();
      else await expect(box).toHaveAccessibleDescription(problem);
      await page.reload();
      await boss.arrive('Clinic details');
      await expect(box).toHaveValue(before);
    }
  });

  const member = { fullName: clinic.name('Meera'), username: `smoke.${clinic.tag}` };
  const staff = await clinic.stranger();
  await clinic.job('a login for a new member of the staff', staff, async () => {
    // Passwords are on screen here, so this is a window without a recording as well.
    const office = await clinic.secondWindow(boss, { isSecret: true });
    const list = async () => {
      await office.open('/settings/staff', 'Staff logins');
      return office.row(member.fullName);
    };
    const openMember = async (): Promise<Locator> => {
      await (await list()).getByRole('button', { name: member.fullName }).click();
      const dialog = office.page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      return dialog;
    };

    await list();
    await office.button('Add staff').click();
    const dialog = office.page.getByRole('dialog');
    await dialog.getByLabel('Full name').fill(member.fullName);
    await dialog.getByLabel('Username').fill(member.username);
    await dialog.getByRole('radio', { name: /^Lab/ }).check();
    await dialog.getByRole('button', { name: 'Add staff' }).click();
    if (isDemo) {
      await expect(dialog.getByText(WORDS.switchedOff)).toBeVisible();
      await expect(await list()).toHaveCount(0);
      return;
    }
    await expect(dialog.getByRole('heading', { name: 'Login is ready' })).toBeVisible();
    await expect(dialog.getByText(`Send this to ${member.fullName}:`)).toBeVisible();
    const steps = await copySteps(office);
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(office.row(member.fullName)).toContainText('Temporary password');
    await expect(office.row(member.fullName)).toContainText('Never');

    // From here on with nothing but the steps, not even where the app is.
    const stepAfter = (words: string) => steps.split(words)[1]!.split('\n')[0]!;
    const temporary = stepAfter('Temporary password: ');
    const username = stepAfter('Username: ');
    await staff.page.goto(stepAfter('Open '));
    expect(new URL(staff.page.url()).origin).toBe(new URL(office.page.url()).origin);
    await staff.arrive('Sign in');
    // No password has a zero in it.
    await signInWith(staff, username, `${temporary.slice(0, -1)}0`);
    await expect(staff.page.getByText('Wrong username or password.')).toBeVisible();
    // The first sign-in leads to a password of their own, and nowhere else.
    await signInWith(staff, username, temporary);
    await staff.arrive('Choose a new password');
    await staff.page.goto('/lab');
    await staff.arrive('Choose a new password');
    const [own, other] = [`own-${randomUUID()}`, `other-${randomUUID()}`];
    await changePassword(staff, temporary, own);
    await staff.lookAtHome();
    await staff.start('New lab bill', 'New lab bill');
    await expect(await list()).toHaveCount(1);
    await expect(office.row(member.fullName)).not.toContainText(
      /Temporary password|Never/
    );

    // They change it, sign in with it, and change it back.
    for (const [from, to] of [
      [own, other],
      [other, own],
    ] as const) {
      await openChangePassword(staff);
      await changePassword(staff, from, to);
      await staff.signOut();
      await signInWith(staff, member.username, to);
      await staff.arrive(HOME_TITLE);
    }
    await staff.signOut();
    await signInWith(staff, member.username, other);
    await expect(staff.page.getByText('Wrong username or password.')).toBeVisible();
    await signInWith(staff, member.username, own);
    await staff.arrive(HOME_TITLE);

    // Another desk: the next screen is already that of the pharmacy.
    const role = await openMember();
    await role.getByRole('radio', { name: /^Pharmacy/ }).check();
    await role.getByRole('button', { name: 'Save role' }).click();
    await expect(role).toBeHidden();
    await expect(office.row(member.fullName)).toContainText('pharmacy');
    // The button at the top is another one now, and leaves the title more room.
    await staff.lookAtHome();
    await staff.start('New sale', 'New sale');
    await staff.open('/lab', 'Not allowed');

    // Forgotten: the old password and the open window stop working at once.
    const forgotten = await openMember();
    await forgotten.getByRole('button', { name: 'Make a new password' }).click();
    await expect(
      forgotten.getByRole('heading', { name: 'New password is ready' })
    ).toBeVisible();
    const next = await temporaryPassword(forgotten);
    await forgotten.getByRole('button', { name: 'Done' }).click();
    await staff.page.goto('/');
    await expect(staff.page).toHaveURL(/\/login/);
    await signInWith(staff, member.username, own);
    await expect(staff.page.getByText('Wrong username or password.')).toBeVisible();
    await signInWith(staff, member.username, next);
    await staff.arrive('Choose a new password');
    await changePassword(staff, next, other);
    await staff.arrive(HOME_TITLE);

    // Gone: signed out at once, and not let in again.
    await openMember();
    await removeAccess(office);
    await expect(office.row(member.fullName)).toContainText('No access');
    await staff.page.goto('/patients');
    await expect(staff.page).toHaveURL(/\/login/);
    await signInWith(staff, member.username, other);
    await expect(staff.page.getByText('Wrong username or password.')).toBeVisible();
    await boss.open('/settings/staff', 'Staff logins');
    await expect(boss.row(member.fullName)).toContainText('No access');
  });

  await clinic.job('the links for AI assistants', boss, async () => {
    await boss.open('/settings/assistants', 'Assistants');
    // Anyone may open the demo, so it hands out no working link.
    if (!isPublicDemo) return;
    await boss.button('Add a link').click();
    const dialog = boss.dialog('Add a link');
    await dialog.getByLabel('Name of the assistant').fill(`Smoke ${clinic.tag}`);
    await dialog.getByRole('button', { name: 'Make the link' }).click();
    await expect(dialog.getByText(WORDS.switchedOff)).toBeVisible();
    await boss.open('/settings/assistants', 'Assistants');
    await expect(boss.main.getByText('No links yet')).toBeVisible();
  });

  await clinic.job('take a doctor and a price off the lists', boss, async () => {
    await boss.open('/settings/doctors', 'Doctors');
    await boss.follow(page.getByRole('link', { name: doctor.name }), doctor.name);
    await takeDoctorOff(boss);
    await boss.open('/settings/services?dept=opd', 'Price lists');
    await boss.button(`Change ${dressing.name}`).click();
    await boss.button(WORDS.removePrice).click();
    await expect(
      serviceLine(boss, dressing.name).getByRole('button', { name: /^Put back/ })
    ).toBeVisible();
    await boss.open('/opd/new', 'New visit');
    await expect(boss.main).not.toContainText(doctor.name);
    await boss.open('/opd/bill/new', 'OPD bill without a visit');
    await expect(boss.main).not.toContainText(dressing.name);
    // The bills keep both.
    await openBill(boss, firstBill);
    await expect(boss.main).toContainText(doctor.name);
    await expect(boss.main).toContainText(dressing.name);
  });

  await clinic.job('the audit log has all of it', boss, async () => {
    await boss.menu('Reports');
    await boss.follow(boss.main.getByRole('link', { name: /^Audit log/ }), 'Audit log');
    await expectInAudit(boss, [
      `Added ${doctor.name} to the doctors`,
      `Added ${dressing.name} to the price list at ₹90`,
      `Changed ${dressing.name} on the price list, now ₹120`,
      `Cancelled bill ${secondBill.no} of ₹500`,
      `Made bill ${firstBill.no} of ₹620, ₹620 paid`,
      `Refunded ₹120 (Cash), voucher ${voucher}`,
      `Corrected ₹620 on receipt ${receipt} from Cash to UPI`,
      'Took ₹120 (Cash), receipt RCP/',
      ...(isDemo
        ? []
        : [
            `Added ${member.fullName} to the staff as lab`,
            `Changed the role of ${member.fullName} to pharmacy`,
            `Gave ${member.fullName} a new temporary password`,
            `Wrong password for ${member.fullName}`,
            `Stopped ${member.fullName} from signing in`,
          ]),
      `Removed ${doctor.name} from the doctors`,
      `Took ${dressing.name} off the price list`,
    ]);
  });

  await clinic.job('sign out, and "back" shows nothing', boss, () =>
    signOutForGood(clinic, 'owner', '/reports/day-end', 'Day-end collection')
  );
});

test('doctor', async ({ clinic }) => {
  const desk = await clinic.desk('doctor');
  const { page } = desk;
  const boss = await clinic.desk('owner');
  const counter = await clinic.desk('front_desk');
  // The password is typed here, so nothing of it is recorded.
  const pen = await clinic.secondWindow(desk, { isSecret: true });
  const asksPassword = !(await isPublicDemo(desk));

  const [own, other] = [newPerson(clinic, 'Savita'), newPerson(clinic, 'Tarun')];
  const colleague = { name: clinic.name('Dr'), fee: 500, followUpFee: 200, share: '50' };
  let doctorName: string;
  let patient: Patient;
  let stay: string;
  let ipNo: string;
  let otherStay: string;
  await clinic.job('the desk admits a patient of this doctor', counter, async () => {
    await boss.open('/settings/staff', 'Staff logins');
    const username = process.env.E2E_USER_DOCTOR!.toLowerCase();
    const login = boss.main
      .getByRole('row')
      .filter({ has: boss.page.getByText(username, { exact: true }) });
    const works = await login.getByText(/^Doctor: /).innerText();
    doctorName = works.replace('Doctor: ', '');
    await addDoctor(boss, colleague);

    patient = await register(counter, own);
    await admit(counter, own, doctorName);
    stay = new URL(counter.page.url()).pathname;
    ipNo = await factOf(counter, 'Admission no.').innerText();
    await register(counter, other);
    await admit(counter, other, colleague.name);
    otherStay = new URL(counter.page.url()).pathname;
  });

  await clinic.job(
    'the desk writes the summary and cannot sign it',
    counter,
    async () => {
      await counter.open(stay, own.name);
      await expect(counter.main.getByText('Not started', { exact: true })).toBeVisible();
      await counter.follow(
        counter.main.getByRole('link', { name: 'Write summary' }),
        SUMMARY_TITLE
      );
      const form = counter.page;
      await form.getByLabel('Date of discharge').fill(inDays(0));
      await form
        .getByLabel('Discharge type')
        .selectOption({ label: 'Routine discharge' });
      await form.getByLabel('BP (mmHg)').fill('120/80');
      await form.getByLabel('Diagnosis').fill(`Smoke fever ${clinic.tag}`);
      await form.getByLabel('Treatment given').fill('IV fluids\nPlatelets watched');
      await counter.button('Add a medicine').click();
      const medicine = form.getByRole('group', { name: 'Medicine 1' });
      await medicine.getByLabel('Medicine', { exact: true }).fill('Smoke tablet 650');
      await medicine.getByLabel('Dose').fill('1 tablet');
      await medicine.getByLabel('When').fill('Night');
      await medicine.getByLabel('For how long').fill('5 days');
      await form.getByLabel('Follow-up').fill('After 5 days');
      await counter.button('Save draft').click();
      await expect(counter.main.getByText('Saved.').first()).toBeVisible();
      await expect(
        counter.main.getByText(`It can be printed after ${doctorName} has signed.`)
      ).toBeVisible();
      await expect(counter.button('Sign summary')).toHaveCount(0);
      await expect(counter.button('Print')).toHaveCount(0);
      await counter.menu('IPD', WORDS.ipdTitle);
      await expect(counter.row(own.name)).toContainText('Draft');
    }
  );

  const listed = (list: string, person: Person) =>
    cardOf(page, list).getByRole('listitem').filter({ hasText: person.name });
  await clinic.job('Home has the own patients, and no others', desk, async () => {
    await desk.menu('Home');
    await expect(listed('To sign', own)).toContainText(ipNo);
    await expect(listed('To sign', own)).toContainText(patient.uhid);
    // Once on the screen, though the patient is admitted now as well.
    const shown = desk.main.getByRole('listitem').filter({ hasText: own.name });
    await expect(shown).toHaveCount(1);
    await expect(listed('Signed', own)).toHaveCount(0);
    await expect(desk.main).not.toContainText(other.name);
    await expect(desk.main).not.toContainText('₹');
    await desk.follow(
      listed('To sign', own).getByRole('link', { name: own.name }),
      SUMMARY_TITLE
    );
    await expect(page.getByLabel('Diagnosis')).toHaveValue(`Smoke fever ${clinic.tag}`);
    await expect(desk.button('Print')).toHaveCount(0);
  });

  await clinic.job('sign the summary with the own password', pen, async () => {
    await pen.open(`${stay}/summary`, SUMMARY_TITLE);
    if (asksPassword) {
      const dialog = await openSigning(pen, doctorName);
      await typeSecret(passwordBox(dialog), `wrong-${randomUUID()}`);
      await dialog.getByRole('button', { name: 'Sign summary' }).click();
      await expect(dialog.getByRole('alert')).toHaveText('The password is wrong.', {
        timeout: PATIENCE,
      });
      await dialog.getByRole('button', { name: 'Go back' }).click();
      await expect(pen.button('Print')).toHaveCount(0);
    }
    await signSummary(pen, doctorName, asksPassword);
  });

  await clinic.job('print the signed summary on a whole sheet', desk, async () => {
    await desk.open(`${stay}/summary`, SUMMARY_TITLE);
    const paper = desk.main.getByRole('article');
    await expect(paper).toHaveAttribute('data-paper', 'full');
    const today = formatDay(inDays(0));
    for (const text of [
      ...[own.name, patient.uhid, ipNo, '120/80', `Smoke fever ${clinic.tag}`],
      ...['Platelets watched', 'Smoke tablet 650', '1 tabletNight5 days', 'After 5 days'],
      ...[`Admitted on${today}`, `Discharged on${today}`, `Signed by ${doctorName}`],
    ]) {
      await expect(paper).toContainText(text);
    }
    await pressPrint(desk);
    await desk.menu('Home');
    await expect(listed('Signed', own)).toHaveCount(1);
    await expect(listed('To sign', own)).toHaveCount(0);
  });

  await clinic.job('the desk prints a signed summary, no more', counter, async () => {
    await counter.open(stay, own.name);
    await expect(counter.main.getByText('Signed', { exact: true })).toBeVisible();
    await expect(
      counter.main.getByText(`${doctorName}, ${formatDay(inDays(0))}`)
    ).toBeVisible();
    await counter.follow(
      counter.main.getByRole('link', { name: 'Open summary' }),
      SUMMARY_TITLE
    );
    await expect(counter.main.getByRole('article')).toContainText('Smoke tablet 650');
    await expect(counter.button('Correct summary')).toHaveCount(0);
    await expect(counter.page.getByLabel('Diagnosis')).toHaveCount(0);
    await pressPrint(counter);
    await counter.menu('IPD', WORDS.ipdTitle);
    await expect(counter.row(own.name)).toContainText('Signed');
  });

  await clinic.job('correct a signed summary and sign it again', pen, async () => {
    await pen.open(`${stay}/summary`, SUMMARY_TITLE);
    await pen.button('Correct summary').click();
    await pen
      .dialog('Correct this summary?')
      .getByRole('button', { name: 'Correct summary' })
      .click();
    const diagnosis = pen.page.getByLabel('Diagnosis');
    await expect(diagnosis).toHaveValue(`Smoke fever ${clinic.tag}`);
    await expect(pen.button('Print')).toHaveCount(0);
    await diagnosis.fill(`Smoke cough ${clinic.tag}`);
    await signSummary(pen, doctorName, asksPassword);
    const paper = pen.main.getByRole('article');
    await expect(paper).toContainText(`Smoke cough ${clinic.tag}`);
    await expect(paper).not.toContainText('Corrected summary');
    await pen.follow(pen.main.getByRole('link', { name: 'Version 1' }), SUMMARY_TITLE);
    await expect(paper).toContainText('Replaced by a corrected version');
    await expect(paper).toContainText(`Smoke fever ${clinic.tag}`);
    await pen.follow(
      pen.main.getByRole('link', { name: 'Open version 2' }),
      SUMMARY_TITLE
    );
    await expect(paper).toContainText(`Smoke cough ${clinic.tag}`);
  });

  await clinic.job('the patient of another doctor does not exist', desk, async () => {
    await desk.expecting(/^\/ipd\/\d+\/summary/, async () => {
      // The answer is that for a stay that is not there at all.
      for (const path of [otherStay, '/ipd/2147483647']) {
        await desk.open(`${path}/summary`, 'Not found');
        await expect(desk.main.getByText('IPD stay not found')).toBeVisible();
        await expect(desk.main).not.toContainText(other.name);
      }
    });
  });

  await clinic.job('the money and the file of a patient are closed', desk, async () => {
    await counter.open(stay, own.name);
    await chargeOther(counter, { name: 'Smoke room', price: 100 });
    await counter.follow(
      counter.main.getByRole('link', { name: 'Discharge', exact: true }),
      `Discharge ${own.name}`
    );
    await counter.button('Discharge and make final bill').click();
    const bill = await newBill(counter, 'IPD');

    for (const path of [
      ...[bill.address, `${bill.address}/print`, stay, `${stay}/interim`],
      ...[`/patients/${patient.id}`, `/statement/${patient.id}`],
      '/patients',
    ]) {
      await desk.open(path, 'Not allowed');
      await expect(desk.main).not.toContainText(own.name);
    }
    const found = await page.request.post('/api/patients/search', {
      data: { q: own.name },
    });
    expect(found.status(), 'the search for patients').toBe(403);
    // After the discharge the summary is still there.
    await desk.menu('Home');
    await expect(listed('Signed', own)).toHaveCount(1);
    await expect(desk.main.getByRole('link', { name: own.name })).toHaveCount(1);
  });

  await clinic.job('the audit log has the signatures, not the words', boss, async () => {
    await boss.open('/reports/audit', 'Audit log');
    const who = await nameOf(counter);
    await expectInAudit(
      boss,
      [`Started the discharge summary of admission ${ipNo}`],
      who
    );
    await expect(boss.main).not.toContainText(/Smoke (fever|cough)/);
    await boss.open('/reports/audit', 'Audit log');
    const sentences = [
      `Signed the discharge summary of admission ${ipNo}`,
      `Opened the discharge summary of admission ${ipNo} again to correct it, now version 2`,
      `Signed the discharge summary of admission ${ipNo}, version 2`,
      ...(asksPassword
        ? [`Wrong password for signing the discharge summary of admission ${ipNo}`]
        : []),
    ];
    await expectInAudit(boss, sentences, await nameOf(desk));
  });

  await clinic.job('sign out, and "back" shows nothing', desk, () =>
    signOutForGood(clinic, 'doctor', `${stay}/summary`, SUMMARY_TITLE)
  );
});

test('everyone', async ({ clinic }) => {
  // From docs/screens.md, not from the app: this is what was promised.
  const MENU: Record<Role, [label: string, title: string | RegExp][]> = {
    owner: [
      ['Home', HOME_TITLE],
      ['Patients', 'Patients'],
      ['OPD', 'OPD'],
      ['IPD', WORDS.ipdTitle],
      ['Pharmacy', WORDS.pharmacyTitle],
      ['Lab', 'Lab'],
      ['Pending payments', 'Pending payments'],
      ['Reports', 'Reports'],
      ['Settings', 'Clinic details'],
    ],
    front_desk: [
      ['Home', HOME_TITLE],
      ['Patients', 'Patients'],
      ['OPD', 'OPD'],
      ['IPD', WORDS.ipdTitle],
      ['Pharmacy', 'Pharmacy bills'],
      ['Lab', 'Lab bills'],
      ['Pending payments', 'Pending payments'],
      ['My collection', 'My collection'],
    ],
    pharmacy: [
      ['Home', HOME_TITLE],
      ['Patients', 'Patients'],
      ['IPD', WORDS.ipdTitle],
      ['Pharmacy', WORDS.pharmacyTitle],
      ['My collection', 'My collection'],
    ],
    lab: [
      ['Home', HOME_TITLE],
      ['Patients', 'Patients'],
      ['IPD', WORDS.ipdTitle],
      ['Lab', 'Lab'],
      ['My collection', 'My collection'],
    ],
    doctor: [['Home', HOME_TITLE]],
  };
  const MANAGEMENT = [
    '/reports',
    '/reports/doctors',
    '/reports/audit',
    '/settings/clinic',
    '/settings/doctors',
    '/settings/doctors/1',
    '/settings/services',
    '/settings/payout-heads',
    '/settings/staff',
    '/settings/assistants',
  ];
  const COUNTER = [
    '/patients/1/edit',
    '/opd',
    '/opd/new',
    '/opd/bill/new',
    '/opd/1/move',
    '/opd/sittings/1/print',
    '/ipd/new',
    '/ipd/1',
    '/ipd/1/interim',
    '/ipd/1/discharge',
    '/dues',
    '/statement/1',
  ];
  /** For the front desk and the doctor. */
  const SUMMARY = '/ipd/1/summary';
  const DISPENSARY = [
    '/pharmacy',
    '/pharmacy/sale/new',
    '/pharmacy/stock-in',
    '/pharmacy/medicines',
    '/pharmacy/medicines/1',
    '/pharmacy/h1-register',
  ];
  const LABORATORY = ['/lab', '/lab/bill/new'];
  const BILLS = ['/pharmacy/bills', '/lab/bills'];
  const REFUSED: [Role, screens: string[], files: string[]][] = [
    [
      'front_desk',
      [...DISPENSARY, ...LABORATORY, ...MANAGEMENT],
      ['/reports/doctors/csv'],
    ],
    [
      'pharmacy',
      [...COUNTER, SUMMARY, ...LABORATORY, '/lab/bills', ...MANAGEMENT],
      ['/reports/doctors/csv', '/reports/dues/csv'],
    ],
    [
      'lab',
      [...COUNTER, SUMMARY, ...DISPENSARY, '/pharmacy/bills', ...MANAGEMENT],
      ['/reports/doctors/csv', '/reports/dues/csv'],
    ],
    [
      'doctor',
      [
        ...['/patients', '/patients/new', '/patients/1', '/ipd', '/reports/day-end'],
        ...[...COUNTER, ...DISPENSARY, ...LABORATORY, ...BILLS, ...MANAGEMENT],
      ],
      ['/reports/doctors/csv', '/reports/dues/csv', '/reports/day-end/csv'],
    ],
  ];

  for (const role of ['owner', 'front_desk', 'pharmacy', 'lab', 'doctor'] as const) {
    const desk = await clinic.desk(role);
    await clinic.job(`${role}: the menu has what it should`, desk, async () => {
      const menu = await openMenu(desk.page);
      await expect(menu.getByRole('link')).toHaveText([
        ...MENU[role].map(([label]) => entryName(label)),
        'Change password',
      ]);
      await desk.page.goto('/');
      for (const [label, title] of MENU[role]) await desk.menu(label, title);
    });
  }

  for (const [role, screens, files] of REFUSED) {
    const desk = await clinic.desk(role);
    await clinic.job(`${role}: the screens of others are closed`, desk, async () => {
      const opened: string[] = [];
      for (const path of screens) {
        await desk.page.goto(path);
        const heading = desk.page.getByRole('heading', { level: 1 });
        await expect(heading).not.toHaveText('Loading…');
        const title = await heading.innerText();
        if (title !== 'Not allowed') opened.push(`${path}: ${title}`);
        else await desk.inspect();
      }
      for (const path of files) {
        const answer = await desk.page.request.get(path);
        if (answer.status() !== 403) opened.push(`${path}: ${answer.status()}`);
      }
      expect(opened, 'addresses that are not refused').toEqual([]);
    });
  }

  const counter = await clinic.desk('front_desk');
  await clinic.job('a bill of another department is closed', counter, async () => {
    const dressing = { name: clinic.name('dressing'), price: 120 };
    await addService(await clinic.desk('owner'), 'opd', dressing);
    await counter.open('/opd/bill/new', 'OPD bill without a visit');
    const patient = newPerson(clinic, 'Closed');
    await registerInForm(counter, patient);
    await counter.main.getByRole('checkbox', { name: dressing.name }).check();
    await counter.button(/^Make bill/).click();
    const bill = await newBill(counter, 'OPD');
    for (const role of ['pharmacy', 'lab', 'doctor'] as const) {
      const desk = await clinic.desk(role);
      for (const path of [bill.address, `${bill.address}/print`]) {
        await desk.open(path, 'Not allowed');
        await expect(desk.page.getByText(patient.name)).toHaveCount(0);
      }
    }
  });

  await clinic.job('an address that does not exist', counter, async () => {
    // The number of no bill, and of no patient.
    await counter.expecting(/2147483647/, async () => {
      for (const path of ['/bills/2147483647', '/patients/2147483647']) {
        await counter.open(path, 'Not found');
      }
      await counter.open('/', HOME_TITLE);
    });
    await counter.expecting(/^\/nothing-here/, async () => {
      const answer = await counter.page.goto('/nothing-here');
      expect(answer!.status()).toBe(404);
      await counter.arrive('Page not found');
    });
  });

  const stranger = await clinic.stranger();
  await clinic.job('a wrong password', stranger, async () => {
    await signInWith(stranger, `nobody.${clinic.tag}`, randomUUID());
    await expect(stranger.page.getByText('Wrong username or password.')).toBeVisible();
    await expect(stranger.page.getByLabel('Username')).toHaveValue(
      `nobody.${clinic.tag}`
    );
    await stranger.inspect();
  });

  await clinic.job('nothing is open without a login', stranger, async () => {
    const title = stranger.page.getByRole('heading', { level: 1 });
    await stranger.open('/login', WORDS.signInTitle);
    const isDemo = (await title.innerText()) === 'Try the demo as';
    await stranger.page.goto('/');
    if (isDemo) {
      await expect(title).toHaveText(WORDS.frontPageTitle);
    } else await expect(stranger.page).toHaveURL(/\/login/);
    for (const path of [
      ...['/patients', '/bills/1', '/bills/1/print', '/payments/1/print'],
      ...['/reports/day-end/csv', '/reports/dues/csv', '/reports/doctors/csv'],
      ...['/change-password', '/choose-password', '/ipd', SUMMARY, ...BILLS],
      ...[...COUNTER, ...DISPENSARY, ...LABORATORY, ...MANAGEMENT],
    ]) {
      await stranger.page.goto(path);
      await expect(stranger.page, path).toHaveURL(/\/login/);
    }
    await stranger.arrive(WORDS.signInTitle);
  });

  await clinic.job('a receipt link that nobody made', stranger, async () => {
    await stranger.expecting(/^\/r\//, async () => {
      const answer = await stranger.page.goto(`/r/${randomUUID().replaceAll('-', '')}`);
      expect(answer!.status()).toBe(404);
      await expect(stranger.page.getByText('This link does not work.')).toBeVisible();
    });
  });
});

// ---------------------------------------------------------------- parts of the jobs above

const SUMMARY_TITLE = 'Discharge summary';

const passwordBox = (dialog: Locator) =>
  dialog.getByLabel('Your password', { exact: true });

/** From the form of a summary to the window that asks who signs. */
async function openSigning(pen: Desk, doctorName: string): Promise<Locator> {
  await pen.button('Sign summary').click();
  const dialog = pen.dialog('Sign this summary');
  await expect(dialog.getByText(/^Signing as /)).toContainText(doctorName);
  return dialog;
}

/** Up to the paper. Only the open demo, which has no passwords to give, asks for none. */
async function signSummary(pen: Desk, doctorName: string, asksPassword: boolean) {
  const dialog = await openSigning(pen, doctorName);
  await expect(passwordBox(dialog)).toHaveCount(asksPassword ? 1 : 0);
  if (asksPassword) {
    await typeSecret(passwordBox(dialog), process.env.E2E_PW_DOCTOR!);
  }
  await dialog.getByRole('button', { name: 'Sign summary' }).click();
  // Checking a password takes a while on purpose.
  await expect(pen.button('Print')).toBeVisible({ timeout: PATIENCE });
}

/**
 * What "Copy the steps" copies, which is what WhatsApp gets too. They hold a password, so
 * no check here shows them when it fails.
 */
async function copySteps({ page }: Desk): Promise<string> {
  // The clipboard belongs to the whole computer, so the page keeps the text instead.
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => {
      document.documentElement.dataset.copied = text;
    };
  });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Copy the steps' }).click();
  await expect(dialog.getByText(/^Copied\./)).toBeVisible();
  const steps = await page.evaluate(() => document.documentElement.dataset.copied!);
  const link = dialog.getByRole('link', { name: 'Send on WhatsApp' });
  const { origin, searchParams } = new URL((await link.getAttribute('href'))!);
  expect(origin).toBe('https://wa.me');
  expect(searchParams.get('text') === steps, 'WhatsApp gets the same steps').toBe(true);
  return steps;
}

/** One of the numbers of the day at the top of Home. */
async function homeNumber(desk: Desk, label: string): Promise<number> {
  if (new URL(desk.page.url()).pathname !== '/') await desk.open('/', HOME_TITLE);
  else {
    await desk.isQuiet();
    await desk.page.reload();
  }
  const numbers = desk.main.getByRole('list', { name: 'Today', exact: true });
  const number = numbers.getByRole('link', { name: label });
  const text = (await number.innerText()).replace(label, '');
  return text.includes('₹') ? rupeesIn(text) : Number(/\d+/.exec(text)![0]);
}

/** Booked visits of all doctors, from the list of each. */
async function visitsToday(boss: Desk): Promise<number> {
  await boss.open('/opd', 'OPD');
  // Also on a phone, which shows them as a list to choose from.
  const addresses = await boss.page
    .locator('nav[aria-label="Doctors"] a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')!));
  let visits = 0;
  for (const address of addresses) {
    await boss.open(address, 'OPD');
    const counts = await boss.main
      .getByRole('region')
      .getByText(/^\d+ of \d+ booked$/)
      .allInnerTexts();
    visits += counts.reduce((total, text) => total + parseInt(text, 10), 0);
  }
  return visits;
}

/** On the list of a doctor, with the visit open afterwards. */
async function cancelVisit(desk: Desk, person: Person, reason: string): Promise<Locator> {
  const pane = await openVisit(desk, person);
  await pane.getByRole('button', { name: 'Cancel visit' }).click();
  const dialog = desk.page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Cancel this visit' }).click();
  await expect(dialog.getByLabel('Reason')).toHaveAccessibleDescription(
    'Write the reason.'
  );
  await dialog.getByLabel('Reason').fill(reason);
  await dialog.getByRole('button', { name: 'Cancel this visit' }).click();
  await expect(dialog).toBeHidden();
  await expect(pane.getByRole('button', { name: 'Cancel visit' })).toHaveCount(0);
  return pane;
}

/** All that was paid is given back in cash. */
async function cancelBill(boss: Desk, bill: Bill, reason: string): Promise<void> {
  await openBill(boss, bill);
  await boss.button('Cancel bill').click();
  const dialog = boss.dialog(/^Cancel bill/);
  await dialog.getByRole('radio', { name: 'Cash' }).check();
  await dialog.getByLabel('Reason').fill(reason);
  await dialog.getByRole('button', { name: 'Cancel this bill' }).dblclick();
  await expect(dialog).toBeHidden();
  await expect(boss.main.getByText(/^Cancelled on/)).toBeVisible();
}

/** A visit with this doctor, now, paid in cash. */
async function paidVisit(
  desk: Desk,
  person: Person,
  doctor: Doctor,
  addExtras?: () => Promise<void>
): Promise<Bill> {
  // The owner's Home has no button for it.
  await desk.start('New visit', 'New visit', '/opd');
  await registerInForm(desk, person);
  await chooseDoctor(desk, doctor.name);
  await addExtras?.();
  await desk.button('Book and collect fee').click();
  await bookedVisit(desk);
  return billOnScreen(desk, 'OPD');
}

async function patientLink(desk: Desk, { name }: Person): Promise<string> {
  const link = desk.main.getByRole('link', { name });
  return (await link.first().getAttribute('href'))!;
}

async function chargeService(
  desk: Desk,
  name: string,
  { qty = '1', doctor }: { qty?: string; doctor?: string }
): Promise<void> {
  const services = desk.page.getByLabel('Service', { exact: true });
  const option = services.locator('option').filter({ hasText: name });
  await services.selectOption(await option.getAttribute('value'));
  if (doctor) {
    await desk.page
      .getByLabel('Doctor', { exact: true })
      .selectOption({ label: await doctorOption(desk, doctor) });
  }
  await desk.page.getByLabel('Quantity', { exact: true }).fill(qty);
  await desk.button('Add').click();
  await expect(desk.main.getByText(/^Added: /)).toContainText(name);
}

const doctorOption = (desk: Desk, name: string) =>
  desk.page
    .getByLabel('Doctor', { exact: true })
    .locator('option')
    .filter({ hasText: name })
    .innerText();

/** Typed and taken with Enter, as the lab does it. */
async function chooseTest(desk: Desk, name: string): Promise<void> {
  const box = desk.page.getByLabel('Tests', { exact: true });
  await box.fill(name);
  await expect(desk.main.getByText('Press Enter to add it.')).toBeVisible();
  await box.press('Enter');
  await expect(desk.page.getByRole('list', { name: 'Chosen tests' })).toContainText(name);
}

/** "Bills made" on the day-end collection of today, by department. */
async function billedToday(till: Desk): Promise<Record<string, number>> {
  await till.open(`/reports/day-end?date=${istDate()}`, /collection$/);
  const rows = till.page
    .getByRole('table', { name: 'Bills made on this day by department' })
    .getByRole('row');
  const texts = await rows.evaluateAll((all) =>
    all.map((row) => [...row.children].map((cell) => cell.textContent!.trim()))
  );
  const amounts = texts
    .filter((cells) => cells.at(-1)!.includes('₹'))
    // Below "IPD" stands what its value leaves out.
    .map((cells) => {
      const [name] = /^(OPD|IPD|Pharmacy|Lab|Total)/.exec(cells[0]!)!;
      return [name, rupeesIn(cells.at(-1)!)] as const;
    });
  return { OPD: 0, IPD: 0, Pharmacy: 0, Lab: 0, ...Object.fromEntries(amounts) };
}

/** The file says what the screen says, and a desk gets only its own money. */
async function checkDayEndFile(desk: Desk): Promise<void> {
  // Somebody else may be paid between the two.
  await expect(async () => {
    await desk.open('/reports/day-end', /collection$/);
    const { totals } = await readDayEnd(desk);
    const { name, rows } = await downloadCsv(desk);
    expect(name).toContain(`${istDate()}.csv`);
    const [header, ...lines] = rows;
    expect(header).toEqual(['Date', 'Staff', 'Cash', 'UPI', 'Card', 'Bank', 'Total']);
    const total = lines.at(-1)!;
    const { Cash, UPI, Card, Bank, Total } = totals;
    expect(total.slice(2).map(Number)).toEqual([Cash, UPI, Card, Bank, Total]);
    if (desk.name !== 'owner') expect(lines, 'one member of the staff').toHaveLength(2);
  }).toPass({ timeout: 60_000 });
}

/** The report of today. */
async function openShares(boss: Desk): Promise<void> {
  await boss.open(
    `/reports/doctors?from=${istDate()}&to=${istDate()}`,
    WORDS.doctorsReport
  );
}

async function expectShare(
  boss: Desk,
  doctor: Doctor,
  { items, billed, share }: { items: number; billed: number; share: number }
): Promise<void> {
  const cells = boss.row(doctor.name).locator('th, td');
  const texts = await cells.evaluateAll((all) =>
    all.map((cell) => cell.textContent!.trim())
  );
  // Before the name are the initials.
  expect(texts.shift()).toContain(doctor.name);
  expect(texts).toEqual([String(items), inr(billed), inr(share), inr(billed - share)]);
}

async function signInWith(desk: Desk, username: string, password: string) {
  const { page } = desk;
  if (!/\/login/.test(page.url())) await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await typeSecret(page.getByLabel('Password', { exact: true }), password);
  await desk.button('Sign in').click();
  await desk.isQuiet();
}

async function openChangePassword(desk: Desk): Promise<void> {
  const menu = await openMenu(desk.page);
  await desk.follow(
    menu.getByRole('link', { name: 'Change password' }),
    'Change password'
  );
}

async function changePassword(desk: Desk, from: string, to: string): Promise<void> {
  const box = (label: string) => desk.page.getByLabel(label, { exact: true });
  await typeSecret(box('Current password'), from);
  await typeSecret(box('New password'), to);
  await typeSecret(box('New password again'), to);
  await desk.button('Save new password').click();
  await expect(desk.page).not.toHaveURL(/\/(change|choose)-password/, {
    timeout: PATIENCE,
  });
}

/**
 * In a session of its own, because the others are still needed: after "Sign out" neither
 * the button "back" nor the address shows what was open.
 */
async function signOutForGood(
  clinic: Clinic,
  role: Role,
  path: string,
  title: string
): Promise<void> {
  const desk = await clinic.newSession(role);
  const { page } = desk;
  await desk.open(path, title);
  await desk.menu('Home');
  await (await openMenu(page)).getByRole('button', { name: 'Sign out' }).click();
  await desk.arrive(WORDS.signInTitle);
  // Also what is on screen for a blink, until the server has answered.
  const shown = await page.evaluateHandle(() => {
    const titles: string[] = [];
    const look = () => titles.push(document.querySelector('h1')?.textContent ?? '');
    new MutationObserver(look).observe(document, { subtree: true, childList: true });
    return titles;
  });
  const isOpenToAll = (text: string) =>
    WORDS.signInTitle.test(text) || WORDS.frontPageTitle.test(text);
  // To Home, then to the screen before it.
  for (let i = 0; i < 2; i++) {
    await page.goBack();
    await expect
      .poll(async () => {
        const headings = await page.getByRole('heading', { level: 1 }).allInnerTexts();
        return headings.length === 1 && headings.every(isOpenToAll);
      })
      .toBe(true);
    await desk.isQuiet();
  }
  await expect(page).toHaveURL(/\/login/);
  // Gone with the page if "back" loaded a new one, which then came from the server.
  const titles = await shown.jsonValue().catch(() => []);
  expect(titles.filter((text) => text && !isOpenToAll(text))).toEqual([]);
  await page.goto(path);
  await desk.arrive(WORDS.signInTitle);
}
