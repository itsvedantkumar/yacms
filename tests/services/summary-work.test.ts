import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { DoctorHome } from '@/app/(app)/doctor-home';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { dischargeSummaries } from '@/db/schema';
import { ForbiddenError } from '@/domain/errors';
import { listSummaryWork } from '@/services/summaries';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor, makeAdmission, makeDoctor, makePatient } from '../helpers/fixtures';

const DAY = 86_400_000;
const NONE = { toSign: [], admitted: [], signed: [] };
let testDb: TestDb;
let db: Db;
let desk: Actor;
let doctorId: number;
let otherDoctorId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  desk = await makeActor(db, 'front_desk');
  doctorId = (await makeDoctor(db)).id;
  otherDoctorId = (await makeDoctor(db)).id;
});
afterAll(() => testDb.close());

const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
const doctor = (id: number | null | undefined): Actor => ({
  ...{ id: desk.id, role: 'doctor', name: 'Dr Test', doctorId: id },
});

/** One stay, and its versions: the days since each was signed, or `null` for a draft. */
async function stay(
  name: string,
  { of = doctorId, isOpen = false, versions = [] as (number | null)[], since = 5 }
) {
  const createdBy = desk.id;
  const patient = await makePatient(db, { name, createdBy });
  const admission = await makeAdmission(db, {
    ...{ patientId: patient.id, doctorId: of, createdBy, room: 'Room 2' },
    admittedAt: daysAgo(since),
    ...(isOpen ? {} : { status: 'discharged', dischargedAt: daysAgo(1) }),
  });
  for (const [i, signedDaysAgo] of versions.entries()) {
    await db.insert(dischargeSummaries).values({
      ...{ admissionId: admission.id, version: i + 1, createdBy, updatedBy: createdBy },
      ...{ vitals: {}, diagnosis: '', treatment: '', medicines: [], followUp: '' },
      ...(signedDaysAgo === null
        ? {}
        : { signedAt: daysAgo(signedDaysAgo), signedBy: createdBy, signerName: 'Dr' }),
    });
  }
  return { patient, admission };
}
const htmlOf = async (actor: Actor) =>
  renderToStaticMarkup(await DoctorHome({ db, actor }));

test('a doctor without patients is told so', async () => {
  expect(await listSummaryWork(db, doctor(doctorId))).toEqual(NONE);
  const html = await htmlOf(doctor(doctorId));
  expect(html).toContain('No patients admitted under you');
  expect(html).not.toContain('<table');
});

test('a login without a doctor is told that, not that there are no patients', async () => {
  const html = await htmlOf(doctor(null));
  expect(html).toContain('Your login is not linked to a doctor');
  expect(html).not.toContain('No patients admitted under you');
});

test('a doctor sees the own stays by what waits for the signature', async () => {
  const draft = await stay('Asha Draft', { versions: [null] });
  await stay('Bina Open', { isOpen: true, since: 2 });
  await stay('Chand Open Draft', { isOpen: true, since: 9, versions: [null] });
  const signed = await stay('Dev Signed', { versions: [3] });
  await stay('Esha Corrected', { since: 4, versions: [6, null] });
  await stay('Firoz Signed Again', { versions: [50, 1] });
  await stay('Gita Long Ago', { versions: [31] });
  await stay('Hari Without', {});
  const all = [null, 1, 31].map((day) => (day === null ? [null] : [day]));
  for (const versions of all) {
    await stay('Not Mine', { of: otherDoctorId, isOpen: versions[0] === null, versions });
  }

  const work = await listSummaryWork(db, doctor(doctorId));
  const names = (rows: { patientName: string }[]) => rows.map((row) => row.patientName);
  // Whoever has waited longest is first.
  expect(names(work.toSign)).toEqual([
    'Chand Open Draft',
    'Asha Draft',
    'Esha Corrected',
  ]);
  expect(names(work.admitted)).toEqual(['Chand Open Draft', 'Bina Open']);
  // And what was signed last.
  expect(names(work.signed)).toEqual(['Firoz Signed Again', 'Dev Signed']);
  const facts = ({ patient, admission }: typeof draft) => ({
    ...{ admissionId: admission.id, ipNo: admission.ipNo, room: 'Room 2' },
    ...{ patientId: patient.id, patientName: patient.name, uhid: patient.uhid },
    admittedAt: admission.admittedAt,
  });
  expect(work.toSign[1]).toEqual(facts(draft));
  expect(work.signed[1]).toEqual({ ...facts(signed), signedAt: expect.any(Date) });
  expect(work.signed[1]!.signedAt.getTime()).toBeLessThan(daysAgo(2).getTime());

  const others = await listSummaryWork(db, doctor(otherDoctorId));
  expect(Object.values(others).map((rows) => rows.length)).toEqual([1, 1, 1]);
  expect(new Set(Object.values(others).flatMap((rows) => names(rows)))).toEqual(
    new Set(['Not Mine'])
  );
});

test('an owner linked to a doctor sees the stays of that doctor', async () => {
  const owner = { ...(await makeActor(db, 'owner')), doctorId: otherDoctorId };
  const { toSign } = await listSummaryWork(db, owner);
  expect(toSign.map(({ patientName }) => patientName)).toEqual(['Not Mine']);
});

test('with nothing to sign, the list of the stays is called Admitted now', async () => {
  const { id } = await makeDoctor(db);
  await stay('Ira Open', { of: id, isOpen: true });
  const html = await htmlOf(doctor(id));
  expect(html).toContain('No summary is waiting for you.');
  expect(html).toMatch(/<h2[^>]*>Admitted now</);
  expect(html).not.toContain('Also admitted');
});

test('whoever is linked to no doctor gets nothing, and other desks are refused', async () => {
  for (const actor of [desk, doctor(null), doctor(undefined)]) {
    expect(await listSummaryWork(db, actor)).toEqual(NONE);
  }
  for (const role of ['pharmacy', 'lab'] as const) {
    const actor = { ...(await makeActor(db, role)), doctorId };
    await expect(listSummaryWork(db, actor)).rejects.toThrow(ForbiddenError);
  }
});

test('the home of a doctor has the three lists, which open the summaries, without money', async () => {
  const html = await htmlOf(doctor(doctorId));
  const titles = [...html.matchAll(/<h2[^>]*>([^<]+)</g)].map(([, title]) => title);
  expect(titles).toEqual(['To sign', 'Also admitted', 'Signed']);
  expect(html).toContain('Asha Draft');
  expect(html).toContain('Room 2');
  expect(html).not.toContain('Not Mine');
  expect(html).not.toContain('No patients admitted under you');
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href!);
  const { toSign, admitted, signed } = await listSummaryWork(db, doctor(doctorId));
  // Who is admitted and waits for the signature stands in the first list only.
  const others = admitted.filter(({ patientName }) => patientName === 'Bina Open');
  expect(others).toHaveLength(1);
  expect(links).toEqual(
    [...toSign, ...others, ...signed].map(
      ({ admissionId }) => `/ipd/${admissionId}/summary`
    )
  );
  expect(html).not.toContain('₹');
});
