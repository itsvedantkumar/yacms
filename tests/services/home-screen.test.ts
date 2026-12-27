import { randomUUID } from 'node:crypto';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { FrontDeskHome, LabHome, PharmacyHome } from '@/app/(app)/desk-homes';
import type { Home } from '@/app/(app)/home-parts';
import { OwnerHome } from '@/app/(app)/owner-home';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { dischargeSummaries, doctorLeaves } from '@/db/schema';
import { istDate } from '@/domain/dates';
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

test('a new clinic is told in one line what is still empty, and where to start', async () => {
  const html = await htmlOf(OwnerHome, owner);
  expect(html).toContain('Getting started');
  for (const page of ['doctors', 'services', 'staff', 'clinic']) {
    expect(html).toContain(`href="/settings/${page}"`);
  }
  expect(html).toContain('No payments in these days.');
  expect(html).toContain('No payments today yet.');
  expect(html).toContain('No bill is waiting for money.');
  expect(html).toContain('No doctor sits today.');

  expect(await htmlOf(FrontDeskHome, desk)).toContain('No fee is waiting.');
  const pharmacy = await htmlOf(PharmacyHome, await makeActor(db, 'pharmacy'));
  expect(pharmacy).toContain('Nothing is running low.');
  expect(pharmacy).toContain('Nothing expires in the next 90 days.');
  const lab = await htmlOf(LabHome, await makeActor(db, 'lab'));
  expect(lab).toContain('Nothing is waiting.');
});

test('doctors show their free places, and each visit without a bill leads to its fee', async () => {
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
  const waiting = await book('Asha Waiting', free);
  await book('Ravi Cancelled', free, 'cancelled');
  await book('Meena Waiting', full);
  // Nobody has to pay for a visit to this doctor.
  const { id: doctorId } = await makeDoctor(db, { name: 'Dr Charity', newFeePaise: 0 });
  await book('Zoya Without', {
    doctorId,
    sittingId: (await makeSitting(db, { doctorId })).id,
  });

  const html = await htmlOf(FrontDeskHome, desk);
  const [doctorRow] = rowWith(html, 'Dr Free');
  expect(doctorRow).toContain('1 of 25');
  expect(doctorRow).toContain(`href="/opd?doctor=${free!.doctorId}"`);
  expect(rowWith(html, 'Dr Full')[0]).toContain('Full</span>');
  expect(rowWith(html, 'Dr Away')[0]).toContain('Away</span>');
  const [visitRow] = rowWith(html, 'Asha Waiting');
  expect(visitRow).toContain(`href="/opd?visit=${waiting.id}"`);
  expect(visitRow).toContain('₹500');
  expect(rowWith(html, 'Ravi Cancelled')).toEqual([]);
  expect(rowWith(html, 'Dr Charity')).toHaveLength(1);
  expect(rowWith(html, 'Zoya Without')).toEqual([]);

  const ownerHtml = await htmlOf(OwnerHome, owner);
  expect(ownerHtml).not.toContain('Getting started');
  expect(ownerHtml).toContain('2 fees not collected');
});

test('the owner sees the sum and number of all unpaid bills, and the five oldest', async () => {
  const { id: serviceId } = await makeService(db, { pricePaise: 10_000 });
  for (let i = 1; i <= 7; i++) {
    const { id: patientId } = await makePatient(db, {
      ...{ name: `Debtor ${i}`, createdBy: desk.id },
    });
    await createBill(db, desk, {
      ...{ requestId: randomUUID(), type: 'opd', patientId, discountPaise: 0 },
      lines: [{ kind: 'service', serviceId, qty: i }],
      payments: [],
    });
  }
  const html = await htmlOf(OwnerHome, owner);
  expect(rowWith(html, 'Debtor')).toHaveLength(5);
  expect(rowWith(html, 'Debtor 5')).toHaveLength(1);
  expect(html).toContain('7 bills');
  expect(html).toContain('₹2,800');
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
  expect(rowWith(html, 'Waiting To Sign')[0]).toContain(
    `href="/ipd/${admissionId}/summary"`
  );
  expect(rowWith(html, 'Of Another Doctor')).toEqual([]);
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
  expect(rowWith(html, 'Batch EXP')).toHaveLength(5);
  expect(html).toContain('>6</span>');
});
