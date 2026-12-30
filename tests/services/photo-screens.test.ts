import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { redirect } from 'next/navigation';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import PatientPage from '@/app/(app)/patients/[id]/page';
import DeliveryPage from '@/app/(app)/pharmacy/deliveries/[id]/page';
import MedicinePage from '@/app/(app)/pharmacy/medicines/[id]/page';
import { GET } from '@/app/(app)/photos/[id]/route';
import type { Actor } from '@/auth/permissions';
import { formatDay } from '@/components/format';
import type { Db } from '@/db/client';
import { istDate } from '@/domain/dates';
import { receiveStock } from '@/services/stock';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor, makeMedicine, makePatient, makePhoto } from '../helpers/fixtures';

const session = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock('@/auth/session', () => session);
const client = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@/db/client', () => client);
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
let doctor: Actor;
let patientId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  doctor = await makeActor(db, 'doctor');
});
beforeEach(async () => {
  client.getDb.mockReset().mockResolvedValue(db);
  patientId = (await makePatient(db, { createdBy: front.id })).id;
});
afterAll(() => testDb.close());

const as = (actor: Actor) => session.requireUser.mockResolvedValue(actor);
const open = (id: string) =>
  GET(new Request(`http://clinic.test/photos/${id}`), {
    params: Promise.resolve({ id }),
  });

type Page = (props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string>>;
}) => Promise<ReactElement>;
async function htmlOf(page: Page, actor: Actor, id: string | number, query = {}) {
  as(actor);
  const params = Promise.resolve({ id: String(id) });
  const html = renderToStaticMarkup(
    await page({ params, searchParams: Promise.resolve(query) })
  );
  return html.replaceAll('&#x27;', "'");
}
const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

async function deliver(supplier?: string) {
  const requestId = randomUUID();
  const { id: medicineId } = await makeMedicine(db);
  const batch = { batchNo: 'AB-1', mfgDate: null, expiry: '2099-02-28' };
  await receiveStock(db, pharm, {
    ...{ requestId, supplier },
    rows: [{ medicineId, ...batch, packSize: 15, packMrpPaise: 9_000, packs: 10 }],
  });
  return { deliveryId: requestId, medicineId };
}

// The address of a photo

test('a photo is answered as a picture that nothing keeps a copy of', async () => {
  const { deliveryId } = await deliver();
  const kind = 'supplier_bill';
  const { id } = await makePhoto(db, { kind, deliveryId, createdBy: pharm.id });
  as(pharm);
  const response = await open(id);
  expect(response.status).toBe(200);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    'content-type': 'image/webp',
    'cache-control': 'private, no-store',
    'content-disposition': `inline; filename="photo-${id.slice(0, 8)}.webp"`,
  });
  const file = await readFile('scripts/demo/photos/supplier-bill.webp');
  expect(file.equals(Buffer.from(await response.arrayBuffer()))).toBe(true);
});

test('a photo that is not there and one that is not for this desk are the same 404', async () => {
  const createdBy = pharm.id;
  const { deliveryId } = await deliver();
  const bill = await makePhoto(db, { kind: 'supplier_bill', deliveryId, createdBy });
  const prescription = await makePhoto(db, {
    ...{ kind: 'prescription', patientId, writtenOn: '2026-12-01', createdBy },
  });
  const statusFor = async (actor: Actor, id: string) => {
    as(actor);
    const response = await open(id);
    if (response.status !== 200) expect(await response.text()).toBe('Not found');
    return response.status;
  };
  const both = async (actor: Actor) => [
    await statusFor(actor, bill.id),
    await statusFor(actor, prescription.id),
  ];
  expect(await both(owner)).toEqual([200, 200]);
  expect(await both(pharm)).toEqual([200, 200]);
  expect(await both(front)).toEqual([404, 200]);
  expect(await both(lab)).toEqual([404, 200]);
  expect(await both(doctor)).toEqual([404, 404]);
  for (const id of [randomUUID(), '1', "x' or 1=1"]) {
    expect(await statusFor(owner, id)).toBe(404);
  }
});

test('a signed-out visitor is sent to the login before anything is read', async () => {
  session.requireUser.mockImplementation(async () => redirect('/login'));
  await expect(open(randomUUID())).rejects.toMatchObject({
    digest: expect.stringContaining('/login'),
  });
  expect(client.getDb).not.toHaveBeenCalled();
});

test('a failure keeps its cause out of the answer', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  client.getDb.mockRejectedValue(new Error('Failed query: secret'));
  as(owner);
  const response = await open(randomUUID());
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain('secret');
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
  log.mockRestore();
});

// The delivery

test('a delivery shows the bill beside what was entered, in packs as on the bill', async () => {
  const { deliveryId, medicineId } = await deliver('Example Distributors');
  const about = { kind: 'supplier_bill', deliveryId, createdBy: pharm.id } as const;
  const second = await makePhoto(db, { ...about, page: 2 });
  const first = await makePhoto(db, { ...about, page: 1 });
  const html = await htmlOf(DeliveryPage, pharm, deliveryId);
  const text = textOf(html);
  expect(text).toContain(`From Example Distributors, entered by ${pharm.name}`);
  expect(text).toContain('AB-1 02/2099 10 packs 150 tablets ₹90 for 15');
  expect(html).toContain(`href="/pharmacy/medicines/${medicineId}"`);
  const pages = [...html.matchAll(/<img[^>]*alt="([^"]*)"[^>]*>/g)];
  expect(pages.map(([, alt]) => alt)).toEqual([
    "Supplier's bill, page 1 of 2",
    "Supplier's bill, page 2 of 2",
  ]);
  expect(html.indexOf(`/photos/${first.id}`)).toBeLessThan(
    html.indexOf(`/photos/${second.id}`)
  );
  expect(text).toContain('Page 1 of 2 Open full size');
  expect(html).toContain('href="#entered"');
  expect(text).toContain('What was entered (1 line)');
  expect(html).not.toContain('Remove');
  const forOwner = await htmlOf(DeliveryPage, owner, deliveryId);
  expect(forOwner.match(/aria-label="Remove[^"]*"/g)).toEqual([
    'aria-label="Remove page 1 of 2"',
    'aria-label="Remove page 2 of 2"',
  ]);
});

test('a bill of one photo has no page numbers and nothing to jump over', async () => {
  const { deliveryId } = await deliver();
  const about = { kind: 'supplier_bill', deliveryId, createdBy: pharm.id } as const;
  await makePhoto(db, about);
  const html = await htmlOf(DeliveryPage, owner, deliveryId);
  expect(textOf(html)).toMatch(/Open full size\s+Remove/);
  expect(textOf(html)).not.toContain('Page 1');
  expect(html).not.toContain('href="#entered"');
});

test('a delivery without a photo or a supplier says so', async () => {
  const { deliveryId } = await deliver();
  const text = textOf(await htmlOf(DeliveryPage, pharm, deliveryId));
  expect(text).toContain(formatDay(istDate()));
  expect(text).toContain(`Supplier not given, entered by ${pharm.name}`);
  expect(text).toContain('No photo of the bill This delivery was saved without one.');
  for (const id of [randomUUID(), '1']) {
    await expect(htmlOf(DeliveryPage, pharm, id)).rejects.toMatchObject({
      digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
    });
  }
});

test('a medicine leads to the bill of a batch only when there is a photo of it', async () => {
  const { deliveryId, medicineId } = await deliver();
  const link = `href="/pharmacy/deliveries/${deliveryId}"`;
  expect(await htmlOf(MedicinePage, pharm, medicineId)).not.toContain(link);
  await makePhoto(db, { kind: 'supplier_bill', deliveryId, createdBy: pharm.id });
  expect(await htmlOf(MedicinePage, pharm, medicineId)).toContain(link);
});

// The patient

test('the prescriptions of a patient are listed one by one, the newest first', async () => {
  const about = { kind: 'prescription', patientId, createdBy: front.id } as const;
  const [older, newer] = [randomUUID(), randomUUID()];
  await makePhoto(db, { ...about, draftId: older, writtenOn: '2026-11-12', page: 1 });
  await makePhoto(db, { ...about, draftId: older, writtenOn: '2026-11-12', page: 2 });
  await makePhoto(db, { ...about, draftId: newer, writtenOn: '2026-12-28', page: 1 });
  for (const actor of [front, pharm, lab, owner]) {
    const html = await htmlOf(PatientPage, actor, patientId);
    const text = textOf(html);
    expect(text).not.toContain('None yet.');
    expect(text).toContain('Add prescription');
    expect(text.match(/\d+ \w+ \d{4} Added by User \d+/g)).toEqual([
      `28 Dec 2026 Added by ${front.name}`,
      `12 Nov 2026 Added by ${front.name}`,
    ]);
    expect([...html.matchAll(/alt="([^"]*)"/g)].map(([, alt]) => alt)).toEqual([
      'Prescription of 28 Dec 2026, page 1 of 1',
      'Prescription of 12 Nov 2026, page 1 of 2',
      'Prescription of 12 Nov 2026, page 2 of 2',
    ]);
    // Pages are numbered where there is more than one.
    expect(text.match(/Page \d of \d/g)).toEqual(['Page 1 of 2', 'Page 2 of 2']);
    expect(html.match(/>Open</g)).toHaveLength(3);
    expect(html.includes('Remove')).toBe(actor === owner);
  }
});

test('five prescriptions are shown, whole ones, and the others when asked for', async () => {
  for (let day = 1; day <= 6; day++) {
    const about = { kind: 'prescription', patientId, createdBy: front.id } as const;
    const same = { draftId: randomUUID(), writtenOn: `2026-12-0${day}` };
    await makePhoto(db, { ...about, ...same, page: 1 });
    await makePhoto(db, { ...about, ...same, page: 2 });
  }
  const count = (html: string) => html.split('<img').length - 1;
  const short = await htmlOf(PatientPage, front, patientId);
  expect(count(short)).toBe(10);
  expect(short).not.toContain('1 Dec 2026');
  expect(short).toContain('Show all prescriptions');
  const all = await htmlOf(PatientPage, front, patientId, { all: '1' });
  expect(count(all)).toBe(12);
  expect(all).not.toContain('Show all prescriptions');
});
