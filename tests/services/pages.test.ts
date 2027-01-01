import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import PrintBillPage from '@/app/(app)/bills/[id]/print/page';
import DuesPage from '@/app/(app)/dues/page';
import InterimPage from '@/app/(app)/ipd/[id]/interim/page';
import SummaryPage from '@/app/(app)/ipd/[id]/summary/page';
import AdmittedPage from '@/app/(app)/ipd/page';
import LabBillsPage from '@/app/(app)/lab/bills/page';
import PatientsPage from '@/app/(app)/patients/page';
import PharmacyBillsPage from '@/app/(app)/pharmacy/bills/page';
import H1RegisterPage from '@/app/(app)/pharmacy/h1-register/page';
import MedicinesPage from '@/app/(app)/pharmacy/medicines/page';
import PharmacyPage from '@/app/(app)/pharmacy/page';
import AuditPage from '@/app/(app)/reports/audit/page';
import DayEndPage from '@/app/(app)/reports/day-end/page';
import DoctorsReportPage from '@/app/(app)/reports/doctors/page';
import StaffPage from '@/app/(app)/settings/staff/page';
import StatementPage from '@/app/(app)/statement/[patientId]/page';
import type { Actor } from '@/auth/permissions';
import { sealText } from '@/auth/sealed-text';
import { formatDateTime, formatDay } from '@/components/format';
import type { Db } from '@/db/client';
import {
  admissionCharges,
  admissions,
  assistantLinks,
  bills,
  dischargeSummaries,
  medicines,
  patients,
} from '@/db/schema';
import { istDate } from '@/domain/dates';
import type { SummaryContent } from '@/domain/summary';
import {
  addCharge,
  admitPatient,
  dischargeAndBill,
  removeCharge,
} from '@/services/admissions';
import { logAudit } from '@/services/audit';
import {
  cancelBill,
  createBill,
  type CreateBillInput,
  getBill,
  recordPayment,
} from '@/services/bills';
import { reopenSummary, saveSummaryDraft, signSummary } from '@/services/summaries';
import { insertUser, setActive } from '@/services/users';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makeService,
  updateSettings,
} from '../helpers/fixtures';

const session = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock('@/auth/session', () => session);
const client = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@/db/client', () => client);
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'one-sign-in' }) }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  usePathname: () => '/',
}));

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let lab: Actor;
let doctorId: number;
let roomId: number;
let testId: number;
let medicineId: number;
let patient: typeof patients.$inferSelect;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  client.getDb.mockResolvedValue(db);
  await updateSettings(db, {
    clinicName: 'Example Clinic',
    pharmacyName: 'Example Pharmacy',
    address: '12 Example Road, Pune',
  });
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  doctorId = (await makeDoctor(db, { name: 'Dr Stay' })).id;
  const room = { name: 'Room, one day', dept: 'ipd', pricePaise: 150_000 } as const;
  roomId = (await makeService(db, room)).id;
  testId = (await makeService(db, { dept: 'lab', pricePaise: 30_000 })).id;
  medicineId = (await makeMedicine(db, { scheduleH1: true })).id;
  await makeBatch(db, { medicineId, createdBy: owner.id, qtyOnHand: 10_000 });
});
afterAll(() => testDb.close());
beforeEach(async () => {
  patient = await makePatient(db, { createdBy: front.id });
});

type Page = (props: {
  params: Promise<{ id: string; patientId: string }>;
  searchParams: Promise<Record<string, string>>;
}) => Promise<ReactElement>;

/** The page as this person gets it. */
async function htmlOf(page: Page, actor: Actor, id: number | null = null, query = {}) {
  session.requireUser.mockResolvedValue(actor);
  const params = Promise.resolve({ id: String(id), patientId: String(id) });
  const html = renderToStaticMarkup(
    await page({ params, searchParams: Promise.resolve(query) })
  );
  return html.replaceAll('&#x27;', "'");
}
const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** The cells of each row of the table with this caption, its headings first. */
const rowsOf = (html: string, caption: string) =>
  (html.split(`>${caption}</caption>`)[1] ?? '')
    .split('</table>')[0]!
    .split('</tr>')
    .slice(0, -1)
    .map((row) =>
      row
        .split(/<\/t[hd]>/)
        .slice(0, -1)
        .map((cell) => textOf(cell).trim())
    );

const bill = (actor: Actor, input: Partial<CreateBillInput>) =>
  createBill(db, actor, {
    requestId: randomUUID(),
    type: 'opd',
    patientId: patient.id,
    lines: [{ kind: 'consultation', doctorId, visitType: 'new' }],
    discountPaise: 0,
    payments: [],
    ...input,
  });
/** At Rs 10 a unit. */
const sale = (input: Partial<CreateBillInput> = {}) =>
  bill(pharm, {
    type: 'pharmacy',
    doctorId,
    lines: [{ kind: 'medicine', medicineId, qty: 5 }],
    ...input,
  });
const admit = async () =>
  (await admitPatient(db, front, { patientId: patient.id, doctorId })).admissionId;
/** A room for this day. */
async function roomOn(admissionId: number, chargedOn: string) {
  const { chargeId } = await addCharge(db, front, {
    admissionId,
    serviceId: roomId,
    qty: 1,
  });
  await db
    .update(admissionCharges)
    .set({ chargedOn })
    .where(eq(admissionCharges.id, chargeId));
  return chargeId;
}
const deposit = (admissionId: number, amountPaise: number) =>
  recordPayment(db, front, {
    requestId: randomUUID(),
    admissionId,
    mode: 'cash',
    amountPaise,
  });
const discharge = (admissionId: number) =>
  dischargeAndBill(db, front, {
    requestId: randomUUID(),
    admissionId,
    discountPaise: 0,
    payments: [],
  });
const datesOn = async (billId: number) =>
  (await getBill(db, front, billId)).items.map((item) => item.date);

test('"Add stock" is on the pharmacy pages, and the main button without "New sale"', async () => {
  const lookOf = (html: string, href: string) =>
    html
      .match(/<a [^>]*>/g)!
      .find((link) => link.includes(`href="${href}"`))
      ?.match(/data-button="(\w+)"/)?.[1];
  const [sale, stock] = ['/pharmacy/sale/new', '/pharmacy/stock-in'];
  for (const page of [PharmacyPage, MedicinesPage]) {
    const html = await htmlOf(page, pharm);
    expect([lookOf(html, sale), lookOf(html, stock)]).toEqual(['primary', 'secondary']);
    // Where only the owner makes bills.
    const locked = await htmlOf(page, { ...pharm, staffBilling: false });
    expect([lookOf(locked, sale), lookOf(locked, stock)]).toEqual([undefined, 'primary']);
  }
});

test('a long medicine list starts with 100 medicines, each with all its batches', async () => {
  for (let i = 0; i < 101; i++) {
    const name = `Aaa ${String(i).padStart(3, '0')}`;
    const { id } = await makeMedicine(db, { name });
    for (const batchNo of ['ONE', 'TWO']) {
      await makeBatch(db, { medicineId: id, createdBy: owner.id, batchNo });
    }
  }
  const all = await db.$count(medicines);
  const html = await htmlOf(MedicinesPage, pharm);
  const [, ...rows] = rowsOf(html, 'Medicines and their batches in stock');
  expect(rows).toHaveLength(200);
  expect(rows.slice(-2).map(([name, batchNo]) => [name!.slice(0, 7), batchNo])).toEqual([
    ['Aaa 099', 'ONE'],
    ['Aaa 099', 'TWO'],
  ]);
  expect(textOf(html)).toContain(`the first 100 of ${all} medicines`);
});

test('the staff list says when a doctor login has no doctor', async () => {
  const { id: signsFor } = await makeDoctor(db, { name: 'Dr Listed' });
  const userId = await insertUser(db, null, {
    ...{ username: 'listed', fullName: 'Login Listed', password: 'correct horse 1' },
    ...{ role: 'doctor', doctorId: signsFor },
  });
  const worksAs = async () =>
    rowsOf(await htmlOf(StaffPage, owner), 'Staff logins').find(([name]) =>
      name!.includes('Login Listed')
    )![2];
  expect(await worksAs()).toBe('Doctor: Dr Listed');
  await setActive(db, owner, { userId, isActive: false });
  expect(await worksAs()).toBe('Doctor: not chosen');
  await setActive(db, owner, { userId, isActive: true });
  expect(await worksAs()).toBe('Doctor: not chosen');
});

// Papers

test('a final bill says when the stay was, and the day of every line', async () => {
  const admissionId = await admit();
  const admittedAt = new Date('2026-12-20T03:30:00Z');
  await db.update(admissions).set({ admittedAt }).where(eq(admissions.id, admissionId));
  for (const day of ['2026-12-20', '2026-12-21', '2026-12-22']) {
    await roomOn(admissionId, day);
  }
  const wrong = await roomOn(admissionId, '2026-12-19');
  await removeCharge(db, front, { chargeId: wrong, reason: 'Twice' });
  const { billId: saleId } = await sale({ onIpdAccount: true });
  const soldAt = new Date('2026-12-21T20:00:00Z');
  await db.update(bills).set({ createdAt: soldAt }).where(eq(bills.id, saleId));
  const { billId } = await discharge(admissionId);

  // The medicines were sold after midnight in India.
  const days = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-22'];
  expect(await datesOn(billId)).toEqual(days);
  const [stay] = await db.select().from(admissions).where(eq(admissions.id, admissionId));
  const html = await htmlOf(PrintBillPage, front, billId);
  const text = textOf(html);
  expect(text).toContain(`Admission no. ${stay!.ipNo}`);
  expect(text).toContain('Admitted on 20 Dec 2026, 9:00 am');
  expect(text).toContain(`Discharged on ${formatDateTime(stay!.dischargedAt!)}`);
  for (const day of ['20 Dec 2026', '21 Dec 2026', '22 Dec 2026']) {
    expect(text).toContain(`Room, one day ${day} 1 ₹1,500`);
  }

  // After it is cancelled the charges change, but not what this bill was for.
  await cancelBill(db, owner, { billId, reason: 'Charge missing' });
  const [first] = await db
    .select()
    .from(admissionCharges)
    .where(
      and(
        eq(admissionCharges.admissionId, admissionId),
        eq(admissionCharges.chargedOn, '2026-12-20')
      )
    );
  await removeCharge(db, front, { chargeId: first!.id, reason: 'Came at night' });
  await roomOn(admissionId, '2026-12-23');
  const again = await discharge(admissionId);
  expect(await datesOn(billId)).toEqual(days);
  expect(textOf(await htmlOf(PrintBillPage, front, billId))).not.toContain(
    'Discharged on'
  );
  expect(await datesOn(again.billId)).toEqual([
    ...['2026-12-21', '2026-12-22', '2026-12-23'],
    '2026-12-22',
  ]);

  // Lines that are not those of the charges get no day rather than a wrong one.
  await db
    .update(admissionCharges)
    .set({ qty: 2 })
    .where(eq(admissionCharges.admissionId, admissionId));
  expect(await datesOn(again.billId)).toEqual([null, null, null, '2026-12-22']);
});

/** What a browser repeats on every sheet, and what it keeps together at the end. */
function sheetsOf(html: string) {
  const paper = html.slice(html.indexOf('data-paper'));
  const end = paper.indexOf('</thead>');
  const [, closing = ''] = paper.slice(end).split('class="break-inside-avoid"');
  return { head: textOf(paper.slice(0, end)), closing: textOf(closing) };
}

test('every sheet says whose it is, and the last words stand with the total', async () => {
  const admissionId = await admit();
  await roomOn(admissionId, istDate());
  await deposit(admissionId, 100_000);
  const [stay] = await db.select().from(admissions).where(eq(admissions.id, admissionId));

  const interim = sheetsOf(await htmlOf(InterimPage, front, admissionId));
  const who = `${patient.name} ${patient.uhid}`;
  expect(interim.head).toContain(`${who} Interim bill, ${stay!.ipNo}`);
  expect(interim.closing).toContain('Total so far ₹1,500');
  expect(interim.closing).toContain('This is not the final bill.');
  // For Safari, which does not repeat the head.
  expect(interim.closing).toContain(
    `${patient.name}, ${patient.uhid}, Interim bill, ${stay!.ipNo}`
  );

  const { billId, billNo } = await discharge(admissionId);
  const final = sheetsOf(await htmlOf(PrintBillPage, front, billId));
  expect(final.head).toContain(`${who} Bill ${billNo}`);
  expect(final.closing).toContain('Total ₹1,500');
  expect(final.closing).toContain('Billed by');

  const statement = sheetsOf(await htmlOf(StatementPage, front, patient.id));
  expect(statement.head).toContain(`${who} Patient statement`);
  expect(statement.closing).toContain('Total due ₹500');
  expect(statement.closing).toContain('Prepared by');
});

const SUMMARY: SummaryContent = {
  dischargeDate: istDate(),
  dischargeType: 'dopr',
  vitals: { bp: '120/80', temperature: '98.4 F' },
  diagnosis: 'Dengue <b>fever</b>\nDiabetes',
  treatment: 'IV fluids',
  medicines: [{ name: 'Paracetamol 650', dose: '1', when: 'Night', days: '5 days' }],
  followUp: 'After 5 days',
};
const PASSWORD = 'correct horse 1';

/** A doctor of this name with a login, and a stay of the patient under him. */
async function stayOfSigner(name: string) {
  const { id: signerId } = await makeDoctor(db, {
    ...{ name, qualification: 'MBBS, MD', registrationNo: 'MMC 77' },
  });
  const id = await insertUser(db, null, {
    ...{
      username: `signer${signerId}`,
      fullName: name,
      role: 'doctor',
      password: PASSWORD,
    },
    doctorId: signerId,
  });
  const signer: Actor = { id, role: 'doctor', name, doctorId: signerId };
  const { admissionId } = await admitPatient(db, front, {
    ...{ patientId: patient.id, doctorId: signerId },
  });
  const signIt = (revision: number | null, content: Partial<SummaryContent> = {}) =>
    signSummary(
      db,
      signer,
      {
        ...{ admissionId, revision, password: PASSWORD },
        content: { ...SUMMARY, ...content },
      },
      { ip: '10.0.0.1', userAgent: 'test' }
    );
  return { signer, admissionId, signIt };
}

test('a summary is a paper once it is signed, and only then', async () => {
  const { signer, admissionId, signIt } = await stayOfSigner('Dr Paper One');
  await saveSummaryDraft(db, front, { admissionId, revision: null, content: SUMMARY });
  for (const actor of [front, signer, owner]) {
    const draft = await htmlOf(SummaryPage, actor, admissionId);
    expect(draft).not.toContain('data-paper');
    expect(draft).not.toContain('>Print<');
    expect(draft.includes('Sign summary')).toBe(actor === signer);
  }
  await signIt(1);

  const html = await htmlOf(SummaryPage, front, admissionId);
  expect(html).toContain('data-paper="full"');
  expect(html).toContain('Print');
  expect(html).not.toContain('<textarea');
  const text = textOf(html);
  const today = formatDay(istDate());
  for (const part of [
    `Patient ${patient.name} Patient ID ${patient.uhid}`,
    `Admitted on ${today} Discharged on ${today} Discharge type DOPR - Discharge on Patient Request Doctor Dr Paper One, MBBS, MD`,
    'Vitals at discharge Temperature 98.4 F BP (mmHg) 120/80 Diagnosis',
    'Dengue &lt;b&gt;fever&lt;/b&gt; Diabetes',
    'Treatment given IV fluids Medicines to take home Medicine Dose When For how long',
    'Paracetamol 650 1 Night 5 days Follow-up After 5 days',
    `Signed by Dr Paper One, MBBS, MD Reg. no. MMC 77 ${today}, `,
  ]) {
    expect(text).toContain(part);
  }
  expect(text).not.toContain('Pulse');
  expect(text).not.toContain('version');
  const sheets = sheetsOf(html);
  expect(sheets.head).toContain(`${patient.name} ${patient.uhid} Discharge summary, `);
  // The signature is never on another sheet than its date.
  expect(sheets.closing).toContain('Signed by Dr Paper One');
  expect(sheets.closing).toContain('Printed by');
  // The desk can only print it.
  expect(html).not.toContain('Correct summary');
  expect(await htmlOf(SummaryPage, signer, admissionId)).toContain('Correct summary');
});

test('the paper says in words that there is no medicine, and leaves out empty vitals', async () => {
  const { admissionId, signIt } = await stayOfSigner('Dr Paper Two');
  await signIt(null, { medicines: [], vitals: {} });
  const text = textOf(await htmlOf(SummaryPage, front, admissionId));
  expect(text).toContain('Medicines to take home None Follow-up');
  expect(text).not.toContain('Vitals');
});

test('a summary signed before there was a discharge type prints without one', async () => {
  const { admissionId, signIt } = await stayOfSigner('Dr Paper Old');
  await signIt(null);
  await db
    .update(dischargeSummaries)
    .set({ dischargeType: null })
    .where(eq(dischargeSummaries.admissionId, admissionId));
  const text = textOf(await htmlOf(SummaryPage, front, admissionId));
  expect(text).toContain(`Discharged on ${formatDay(istDate())} Doctor Dr Paper Old`);
  expect(text).not.toContain('Discharge type');
});

test('the age on a summary is that of the day the patient went home', async () => {
  const { admissionId, signIt } = await stayOfSigner('Dr Paper Three');
  await signIt(null);
  const later = new Date(Date.now() + 3 * 366 * 86_400_000);
  const age = () =>
    htmlOf(SummaryPage, front, admissionId).then(
      (html) => /Age and sex (\d+ y)/.exec(textOf(html))![1]
    );
  const before = await age();
  vi.useFakeTimers({ toFake: ['Date'], now: later });
  try {
    expect(await age()).toBe(before);
  } finally {
    vi.useRealTimers();
  }
});

test('an owner who signs is named beside the doctor of the stay', async () => {
  const { admissionId, signIt } = await stayOfSigner('Dr Paper Four');
  await signIt(null);
  const { id: ownDoctorId } = await makeDoctor(db, {
    ...{ name: 'Dr Paper Boss', qualification: 'MS' },
  });
  const id = await insertUser(db, null, {
    ...{ username: 'boss', fullName: 'Boss', role: 'owner', password: PASSWORD },
    doctorId: ownDoctorId,
  });
  const boss: Actor = { id, role: 'owner', name: 'Boss', doctorId: ownDoctorId };
  await reopenSummary(db, boss, { admissionId });
  await signSummary(
    db,
    boss,
    { admissionId, revision: 2, content: SUMMARY, password: PASSWORD },
    { ip: '10.0.0.1', userAgent: 'test' }
  );
  const text = textOf(await htmlOf(SummaryPage, front, admissionId));
  expect(text).toContain('Doctor Dr Paper Four, MBBS, MD');
  expect(text).toContain('Signed by Dr Paper Boss, MS');
  expect(text).not.toContain('Reg. no. MMC 77');
});

test('a paper that is being corrected, or was, says so', async () => {
  const { signer, admissionId, signIt } = await stayOfSigner('Dr Paper Five');
  const first = () => htmlOf(SummaryPage, front, admissionId, { version: '1' });
  await signIt(null);
  await reopenSummary(db, signer, { admissionId });
  const open = await htmlOf(SummaryPage, front, admissionId);
  expect(open).not.toContain('data-paper');
  expect(open).toContain(`href="/ipd/${admissionId}/summary?version=1"`);
  // The old one can be read meanwhile, but there is nothing to print.
  const meanwhile = await first();
  expect(textOf(meanwhile)).toContain('Replaced by a corrected version');
  expect(meanwhile).not.toContain('Print</button>');

  await signIt(2, { diagnosis: 'Malaria' });
  const second = textOf(await htmlOf(SummaryPage, front, admissionId));
  expect(second).toContain('Corrected summary, version 2');
  expect(second).toContain('Malaria');
  const old = await first();
  expect(textOf(old)).toContain('Replaced by a corrected version');
  expect(textOf(old)).not.toContain('Malaria');
  expect(old).toContain('Print</button>');
  for (const version of ['2x', '0', '3', '']) {
    await expect(
      htmlOf(SummaryPage, front, admissionId, { version })
    ).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  }
});

test('beside a stay the total of a statement is only about finished bills', async () => {
  const textNow = async () => textOf(await htmlOf(StatementPage, front, patient.id));
  // Nobody owes anything, and nobody is admitted.
  expect(await textNow()).toContain('Total due ₹0');

  const admissionId = await admit();
  await roomOn(admissionId, istDate());
  await deposit(admissionId, 100_000);
  const before = await textNow();
  expect(before).not.toContain('Total due');
  expect(before).not.toContain('Paid');
  expect(before).toContain('Not yet billed. Charges so far');
  expect(before).toContain('To pay so far ₹500');

  await bill(front, { payments: [{ mode: 'cash', amountPaise: 20_000 }] });
  const after = await textNow();
  expect(after).toContain('Total of finished bills OPD ₹500');
  expect(after).toContain('Due on finished bills ₹300');
  expect(after).toContain('so not in the total above');
  expect(after).not.toContain('Total due');
});

test('the Schedule H1 register names the pharmacy, and where the doctors are', async () => {
  const typed = 'Dr A. Outside, 4 Long Lane, behind the old market, Pune 411002';
  const own = await sale();
  const outside = await sale({ doctorId: undefined, prescriberName: typed });
  const caption = 'Schedule H1 medicines sold, oldest first';
  const register = () => htmlOf(H1RegisterPage, pharm);
  const headOf = (html: string) => textOf(html.split('hidden print:block')[1]!);
  const without = await register();
  expect(headOf(without)).toContain(
    `Example Pharmacy Example Clinic, 12 Example Road, Pune ${caption}`
  );
  await updateSettings(db, { drugLicenceNo: 'MH-PZ-20B-1' });
  expect(headOf(await register())).toContain('Pune Drug licence no. MH-PZ-20B-1 ');

  const prescribers = new Map(
    rowsOf(without, caption).map((cells) => [cells[0]!.split(' ')[0], cells[2]])
  );
  expect(prescribers.get(own.billNo)).toBe('Dr Stay at this clinic');
  expect(prescribers.get(outside.billNo)).toBe(typed);
});

// Lists and reports

test('the bills of the pharmacy and the lab are listed in the same way', async () => {
  const sold = await sale();
  const tested = await bill(lab, {
    type: 'lab',
    lines: [{ kind: 'lab_test', serviceId: testId }],
    payments: [{ mode: 'cash', amountPaise: 10_000 }],
  });
  const headings = ['Bill', 'Patient', 'Status', 'Total', 'Balance'];
  const today = formatDay(istDate());
  for (const [page, actor, name, { billNo }, status, money] of [
    [PharmacyBillsPage, pharm, 'Pharmacy', sold, 'Unpaid', ['₹50', '₹50']],
    [
      ...([LabBillsPage, lab, 'Lab', tested] as const),
      ...(['Waiting for sample Part paid', ['₹300', '₹200']] as const),
    ],
  ] as const) {
    const [head, newest] = rowsOf(
      await htmlOf(page, actor),
      `${name} bills, newest first`
    );
    expect(head).toEqual(headings);
    expect(newest![0]).toContain(`${billNo} ${today}`);
    expect(newest!.slice(1)).toEqual([
      `${patient.name} ${patient.uhid}`,
      ...[status, ...money],
    ]);
  }
});

test('the list of admitted patients has no column that is empty for all', async () => {
  const headings = async () =>
    rowsOf(await htmlOf(AdmittedPage, front), 'Admitted patients')[0]!;
  await db.delete(admissionCharges);
  await db.update(admissions).set({ status: 'discharged' });
  const admissionId = await admit();
  await roomOn(admissionId, istDate());
  expect((await headings()).slice(-2)).toEqual(['Total', 'To pay']);
  await deposit(admissionId, 200_000);
  expect((await headings()).slice(-2)).toEqual(['Total', 'Deposit left']);
  // Without the money, as before.
  const [head] = rowsOf(await htmlOf(AdmittedPage, pharm), 'Admitted patients');
  expect(head).toEqual(['Patient', 'Room or bed', 'Doctor', 'Admitted']);
});

test('printouts bear the new name of the clinic as soon as another server has saved it', async () => {
  const pages: Page[] = [H1RegisterPage, DayEndPage, DoctorsReportPage];
  for (const page of pages) {
    expect(textOf(await htmlOf(page, owner))).toContain('Example Clinic');
  }
  // Straight into the database: this server is not told.
  await updateSettings(db, { clinicName: 'Renamed Clinic' });
  try {
    for (const page of pages) {
      const text = textOf(await htmlOf(page, owner));
      expect(text).toContain('Renamed Clinic');
      expect(text).not.toContain('Example Clinic');
    }
  } finally {
    await updateSettings(db, { clinicName: 'Example Clinic' });
  }
});

test('the day-end collection says what the value of IPD leaves out', async () => {
  const ipd = async () => {
    const html = await htmlOf(DayEndPage, front);
    const rows = rowsOf(html, 'Bills made on this day by department');
    return rows.find(([name]) => name!.startsWith('IPD'))!;
  };
  // Earlier tests made final bills too.
  await db.update(bills).set({ createdAt: new Date('2026-01-01') });
  const plain = await admit();
  await roomOn(plain, istDate());
  await discharge(plain);
  expect(await ipd()).toEqual(['IPD', '1', '₹0', '₹1,500']);

  const admissionId = await admit();
  await roomOn(admissionId, istDate());
  await sale({ onIpdAccount: true });
  await discharge(admissionId);
  expect(await ipd()).toEqual([
    'IPD Without ₹50 of pharmacy and lab bills, which count on the day they were made',
    ...['2', '₹0', '₹3,000'],
  ]);
});

test('the reports say on paper whose they are', async () => {
  for (const [page, title] of [
    [DayEndPage, 'Day-end collection'],
    [DoctorsReportPage, "Doctors' share"],
  ] as const) {
    const html = await htmlOf(page, owner);
    expect(html).toContain(title);
    expect(html).toMatch(/hidden print:block"><p[^>]*>Example Clinic</);
  }
  expect(textOf(await htmlOf(DayEndPage, front))).toContain(`Taken by ${front.name}`);
});

test('a pending payment is collected from its row, but not by who may not take it', async () => {
  const { billId } = await sale();
  const rowFor = async (actor: Actor) =>
    (await htmlOf(DuesPage, actor))
      .split('<tr')
      .find((row) => row.includes(`href="/dues?bill=${billId}"`))!;
  const collect = /<button[^>]*aria-label="Collect ₹\S+ from \w/;
  expect(await rowFor(front)).toMatch(collect);
  const locked = await rowFor({ ...front, staffBilling: false });
  expect(locked).toContain('₹');
  expect(locked).not.toContain('<button');
});

test('the audit log says through which assistant link something was done', async () => {
  const [link] = await db
    .insert(assistantLinks)
    .values({
      ...{ tokenHash: 'x', userId: pharm.id, label: 'Helper', createdBy: owner.id },
    })
    .returning();
  const through = { ...pharm, assistantLinkId: link!.id };
  await logAudit(db, through, 'patient.create', 'patient', patient.id);
  await logAudit(db, pharm, 'patient.create', 'patient', patient.id);
  await logAudit(db, null, 'login.failed');
  const html = await htmlOf(AuditPage, owner);
  const [, , plain, viaLink] = rowsOf(html, 'Audit log');
  expect(viaLink!.slice(0, 2)).toEqual([
    expect.stringContaining(`Registered patient ${patient.uhid}`),
    expect.stringContaining(`${pharm.name} through the assistant link Helper`),
  ]);
  expect(plain![1]).toContain(pharm.name);
  expect(plain![1]).not.toContain('through');
  // Nobody was signed in for the failed login, so a phone leaves its "Who" out.
  const leavesOutWho = html
    .split(/<tr[ >]/)
    .slice(2, 5)
    .map((row) => /data-label="Who"[^>]*phone:hidden/.test(row));
  expect(leavesOutWho).toEqual([true, false, false]);
});

test('no bill or receipt number can go over two lines', async () => {
  const admissionId = await admit();
  await roomOn(admissionId, istDate());
  await deposit(admissionId, 100_000);
  await sale({ onIpdAccount: true });
  const interim = await htmlOf(InterimPage, front, admissionId);
  const { billId } = await discharge(admissionId);
  const pages = [
    interim,
    await htmlOf(PrintBillPage, front, billId),
    await htmlOf(StatementPage, front, patient.id),
    await htmlOf(DayEndPage, owner),
  ];
  for (const html of pages) {
    // The numbers in the text, each with the classes of all that is around it.
    const paper = html.slice(html.indexOf('id="content"'));
    const open: string[] = [];
    const loose: string[] = [];
    let count = 0;
    for (const [part, close, tag, text] of paper.matchAll(/<(\/?)(\w+)[^>]*>|([^<]+)/g)) {
      if (tag) {
        if (close) open.pop();
        else if (!part.endsWith('/>')) open.push(part);
      } else if (/[A-Z]+\/\d\d-\d\d\/\d+/.test(text!)) {
        count += 1;
        if (!open.some((outer) => outer.includes('whitespace-nowrap'))) loose.push(text!);
      }
    }
    expect(count).toBeGreaterThan(1);
    expect(loose).toEqual([]);
  }
});

test('an address whose search cannot be read says so instead of passing for its result', async () => {
  const LOST = 'search again at the top';
  // A bookmark from before searches were sealed, and one of an earlier sign-in.
  for (const query of [{ q: 'Asha' }, { s: 'A'.repeat(60) }]) {
    const html = await htmlOf(PatientsPage, front, null, query);
    expect(html).toContain(LOST);
    expect(html).toContain('Recently registered');
  }
  expect(await htmlOf(PatientsPage, front)).not.toContain(LOST);
  const found = await htmlOf(PatientsPage, front, null, { s: await sealText('Asha') });
  expect(found).toContain('“Asha”');
  expect(found).not.toContain(LOST);
});
