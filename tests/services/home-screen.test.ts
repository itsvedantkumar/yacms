import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { LabHome, PharmacyHome } from '@/app/(app)/desk-homes';
import { FrontDeskHome } from '@/app/(app)/front-desk-home';
import type { Home } from '@/app/(app)/home-parts';
import { OwnerHome } from '@/app/(app)/owner-home';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { bills, dischargeSummaries, doctorLeaves } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { collectFee } from '@/services/appointments';
import { createBill } from '@/services/bills';
import { createTestDb, type TestDb } from '../helpers/db';
import {
  makeActor,
  makeAdmission,
  makeAppointment,
  makeBatch,
  makeDoctor,
  makeMedicine,
  makePatient,
  makeService,
  makeSitting,
} from '../helpers/fixtures';

let testDb: TestDb;
let db: Db;
let owner: Actor;
let desk: Actor;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  desk = await makeActor(db, 'front_desk');
});
afterAll(() => testDb.close());

const htmlOf = async (RoleHome: Home, actor: Actor) =>
  renderToStaticMarkup(await RoleHome({ db, actor }));
/** The one table row with this text. */
const rowWith = (html: string, text: string) =>
  html.match(/<tr.*?<\/tr>/g)!.filter((row) => row.includes(text));
/** The lines of the short lists with this text. */
const itemsWith = (html: string, text: string) =>
  html.match(/<li.*?<\/li>/g)!.filter((item) => item.includes(text));

test('a new clinic is told in one line what is still empty, and where to start', async () => {
  const html = await htmlOf(OwnerHome, owner);
  expect(html).toContain('Getting started');
  for (const page of ['doctors', 'services', 'staff', 'clinic']) {
    expect(html).toContain(`href="/settings/${page}"`);
  }
  expect(html).toContain('No payments in these days.');
  expect(html).toContain('No payments today yet.');
  expect(html).toContain('Nothing is pending from earlier days.');
  expect(html).toContain('No doctor sits today.');

  const front = await htmlOf(FrontDeskHome, desk);
  expect(front).toContain('No visits booked today');
  expect(front).toContain('No doctor sits today.');
  const pharmacy = await htmlOf(PharmacyHome, await makeActor(db, 'pharmacy'));
  expect(pharmacy).toContain('Nothing is running low.');
  expect(pharmacy).toContain('Nothing expires in the next 90 days.');
  const lab = await htmlOf(LabHome, await makeActor(db, 'lab'));
  expect(lab).toContain('Nothing is waiting.');
});

test('the owner can register someone and start a visit from Home', async () => {
  const html = await htmlOf(OwnerHome, owner);
  expect(html).toContain('href="/patients/new"');
  expect(html).toContain('href="/opd/new"');
});

test('doctors show their tokens, and each unpaid visit can be paid from its row', async () => {
  const doctors = [];
  for (const [name, maxPatients] of [
    ['Dr Free', 5],
    ['Dr Full', 1],
    ['Dr Away', 5],
  ] as const) {
    const { id: doctorId } = await makeDoctor(db, { name });
    // Two sittings of one doctor count together.
    const { id: sittingId } = await makeSitting(db, { doctorId, maxPatients });
    if (name === 'Dr Free') {
      await makeSitting(db, { doctorId, startTime: '17:00', endTime: '19:00' });
    }
    doctors.push({ doctorId, sittingId });
  }
  const [free, full, away] = doctors;
  const createdBy = desk.id;
  await db
    .insert(doctorLeaves)
    .values({ doctorId: away!.doctorId, date: istDate(), createdBy });
  const book = async (
    name: string,
    sitting: typeof free,
    status: 'booked' | 'cancelled' = 'booked'
  ) => {
    const { id: patientId } = await makePatient(db, { name, createdBy });
    return makeAppointment(db, { ...sitting!, patientId, createdBy, status });
  };
  await book('Asha Waiting', free);
  await book('Ravi Cancelled', free, 'cancelled');
  const { id: partPaid } = await book('Meena Waiting', full);
  // To be called and moved: the doctor sees nobody today.
  await book('Kiran Moved', away);
  // Nobody has to pay for a visit to this doctor.
  const { id: doctorId } = await makeDoctor(db, { name: 'Dr Charity', newFeePaise: 0 });
  await book('Zoya Without', {
    doctorId,
    sittingId: (await makeSitting(db, { doctorId })).id,
  });

  const html = await htmlOf(FrontDeskHome, desk);
  const doctorLine = (name: string) => itemsWith(html, name).at(-1);
  expect(doctorLine('Dr Free')).toContain('1 of 25');
  expect(doctorLine('Dr Free')).toContain(`href="/opd?doctor=${free!.doctorId}"`);
  expect(doctorLine('Dr Full')).toContain('Full</span>');
  expect(doctorLine('Dr Away')).toContain('Away</span>');
  const [visitRow] = rowWith(html, 'Asha Waiting');
  expect(visitRow).toMatch(/href="\/patients\/\d+"/);
  expect(visitRow).toContain('₹500');
  expect(visitRow).toContain('Collect ₹500 from Asha Waiting');
  expect(rowWith(html, 'Kiran Moved')[0]).not.toContain('Collect ₹');
  expect(rowWith(html, 'Ravi Cancelled')).toEqual([]);
  expect(rowWith(html, 'Zoya Without')[0]).toContain('No fee');
  // The doctor who is away counts neither with visits nor with places.
  expect(html).toContain('Three doctors are sitting today.');
  expect(html).toContain('3 of 46 tokens given');
  expect(html).toContain('₹1,000');
  expect(html).toContain('From 2 patients');

  const locked = await htmlOf(FrontDeskHome, { ...desk, staffBilling: false });
  expect(rowWith(locked, 'Asha Waiting')[0]).toContain('₹500');
  expect(locked).not.toContain('Collect ₹');

  const ownerHtml = await htmlOf(OwnerHome, owner);
  expect(ownerHtml).not.toContain('Getting started');
  expect(ownerHtml).toContain('From 2 patients');
  expect(ownerHtml).toContain('With three doctors');

  await collectFee(db, desk, {
    ...{ appointmentId: partPaid, requestId: randomUUID(), lines: [], discountPaise: 0 },
    payments: [{ mode: 'cash', amountPaise: 300_00 }],
  });
  const paidHtml = await htmlOf(OwnerHome, owner);
  /** Patients, fees collected and not collected in the row of a doctor. */
  const figures = (name: string) =>
    [...rowWith(paidHtml, name)[0]!.matchAll(/<td.*?<\/td>/g)]
      .slice(1)
      .map(([cell]) => cell.replace(/<[^>]*>/g, ''));
  expect(rowWith(paidHtml, 'Dr Full')[0]).toContain(
    `href="/opd?doctor=${full!.doctorId}"`
  );
  // A cancelled visit counts for nothing.
  expect(figures('Dr Free')).toEqual(['1', '₹0', '₹500']);
  expect(figures('Dr Full')).toEqual(['1', '₹300', '₹200']);
  expect(figures('Dr Away')).toEqual(['Away', '', '']);
  expect(figures('Dr Charity')).toEqual(['1', '₹0', 'None']);
  expect(paidHtml).toMatch(/Collected today.*?₹300.*?Nothing by this time last \w+day/);
});

test('the lab sees the five that have waited longest, with their tests', async () => {
  const { id: serviceId } = await makeService(db, { dept: 'lab', name: 'Sugar' });
  const lab = await makeActor(db, 'lab');
  for (let i = 1; i <= 6; i++) {
    const patient = await makePatient(db, { name: `Tested ${i}`, createdBy: lab.id });
    const { billId } = await createBill(db, lab, {
      ...{ requestId: randomUUID(), type: 'lab', patientId: patient.id },
      ...{ discountPaise: 0, payments: [{ mode: 'cash', amountPaise: 100_00 }] },
      lines: [{ kind: 'lab_test', serviceId }],
    });
    const createdAt = new Date(Date.now() - i * 60_000);
    await db.update(bills).set({ createdAt }).where(eq(bills.id, billId));
  }
  const html = await htmlOf(LabHome, lab);
  const rows = rowWith(html, 'Tested ');
  expect(rows.map((row) => /Tested \d/.exec(row)![0])).toEqual(
    [6, 5, 4, 3, 2].map((i) => `Tested ${i}`)
  );
  expect(rows[0]).toMatch(/href="\/bills\/\d+"/);
  expect(rows[0]).toContain('Sugar');
  expect(rows[0]).toContain('Waiting for sample');
  expect(html).toContain('href="/lab"');
  expect(html).toMatch(/Samples to take.*?>6<.*?Reports to finish.*?>0<.*?None waiting/);

  const createdAt = new Date('2026-01-05T10:00:00+05:30');
  await db.update(bills).set({ createdAt }).where(eq(bills.createdBy, lab.id));
  expect(await htmlOf(LabHome, lab)).toContain('The oldest from 5 Jan 2026');
});

test('a second sitting of a doctor stands apart, because its tokens start at 1 again', async () => {
  const { id: doctorId } = await makeDoctor(db, { name: 'Dr Twice' });
  for (const [startTime, endTime] of [
    ['09:00', '11:00'],
    ['18:00', '20:00'],
  ] as const) {
    const sitting = await makeSitting(db, { doctorId, startTime, endTime });
    const { id: patientId } = await makePatient(db, { createdBy: desk.id });
    await makeAppointment(db, {
      ...{ doctorId, sittingId: sitting.id, patientId, createdBy: desk.id },
    });
  }
  const html = await htmlOf(FrontDeskHome, desk);
  expect(rowWith(html, 'Dr Twice, 9:00 am to 11:00 am')).toHaveLength(1);
  expect(rowWith(html, 'Dr Twice, 6:00 pm to 8:00 pm')).toHaveLength(1);
});

test('pending payments are the five oldest bills of earlier days', async () => {
  const { id: serviceId } = await makeService(db, { pricePaise: 10_000 });
  for (let i = 1; i <= 7; i++) {
    const { id: patientId } = await makePatient(db, {
      ...{ name: `Debtor ${i}`, createdBy: desk.id },
    });
    const { billId } = await createBill(db, desk, {
      ...{ requestId: randomUUID(), type: 'opd', patientId, discountPaise: 0 },
      lines: [{ kind: 'service', serviceId, qty: i }],
      payments: [],
    });
    // The seventh was made today, so it is not from an earlier day.
    if (i < 7) {
      const createdAt = new Date(Date.now() - (10 - i) * 24 * 60 * 60 * 1000);
      await db.update(bills).set({ createdAt }).where(eq(bills.id, billId));
    }
  }
  for (const html of [
    await htmlOf(OwnerHome, owner),
    await htmlOf(FrontDeskHome, desk),
  ]) {
    const names = itemsWith(html, 'Debtor').map((item) => /Debtor \d/.exec(item)![0]);
    expect(names).toEqual([1, 2, 3, 4, 5].map((i) => `Debtor ${i}`));
  }
});

test('an owner who is a doctor sees the summaries that wait for the own signature', async () => {
  const TITLE = 'Summaries to sign';
  const createdBy = desk.id;
  const { id: doctorId } = await makeDoctor(db);
  const signer = { ...owner, doctorId };
  const draftFor = async (name: string, stayDoctorId: number) => {
    const { id: patientId } = await makePatient(db, { name, createdBy });
    const stay = { patientId, doctorId: stayDoctorId, createdBy };
    const { id: admissionId } = await makeAdmission(db, stay);
    await db.insert(dischargeSummaries).values({
      ...{ admissionId, version: 1, createdBy, updatedBy: createdBy },
      ...{ vitals: {}, medicines: [], diagnosis: '', treatment: '', followUp: '' },
    });
    return admissionId;
  };
  await draftFor('Of Another Doctor', (await makeDoctor(db)).id);
  expect(await htmlOf(OwnerHome, signer)).not.toContain(TITLE);

  const admissionId = await draftFor('Waiting To Sign', doctorId);
  const html = await htmlOf(OwnerHome, signer);
  expect(html).toContain(TITLE);
  expect(itemsWith(html, 'Waiting To Sign')[0]).toContain(
    `href="/ipd/${admissionId}/summary"`
  );
  expect(itemsWith(html, 'Of Another Doctor')).toEqual([]);
  expect(await htmlOf(OwnerHome, owner)).not.toContain(TITLE);
});

test('a list with a full screen of its own shows five rows', async () => {
  const pharmacy = await makeActor(db, 'pharmacy');
  for (let i = 1; i <= 6; i++) {
    const { id: medicineId } = await makeMedicine(db, { name: `Syrup ${i}` });
    const batch = { medicineId, createdBy: pharmacy.id, expiry: istDate() };
    await makeBatch(db, { ...batch, batchNo: `EXP${i}`, qtyOnHand: 500 });
  }
  const html = await htmlOf(PharmacyHome, pharmacy);
  expect(itemsWith(html, 'Batch EXP')).toHaveLength(5);
  expect(html).toContain('>6</span>');
});
