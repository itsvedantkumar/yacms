import { randomUUID } from 'node:crypto';
import { desc, eq, isNotNull, sql } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import * as uploadRoute from '@/app/api/assistant/[token]/photos/route';
import * as pathRoute from '@/app/api/assistant/[token]/route';
import * as headerRoute from '@/app/api/assistant/route';
import { connectMessage, linkInstructions } from '@/assistant/instructions';
import type { Actor } from '@/auth/permissions';
import { type Db, getDb } from '@/db/client';
import {
  assistantDrafts,
  auditLog,
  medicines,
  patients,
  photos,
  services,
  stockMovements,
  users,
} from '@/db/schema';
import { istDate } from '@/domain/dates';
import { createAssistantLink } from '@/services/assistant-links';
import { createPatient } from '@/services/patients';
import { deliveryPhotos, patientPrescriptions, removePhoto } from '@/services/photos';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor } from '../helpers/fixtures';

vi.mock('@/db/client', () => ({ getDb: vi.fn() }));

const DAY = 24 * 60 * 60_000;

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let jpeg: Buffer;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  vi.mocked(getDb).mockResolvedValue(db);
  jpeg = await sharp({
    create: { width: 40, height: 30, channels: 3, background: '#ddeeff' },
  })
    .jpeg()
    .toBuffer();
});
beforeEach(async () => {
  await db.execute(sql`truncate users, medicines, services cascade`);
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
});
afterAll(() => testDb.close());

// Talking to the endpoint as an assistant does

const ADDRESS = 'http://localhost:3000/api/assistant';

async function linkFor(person: Actor) {
  const input = { userId: person.id, label: 'Helper' };
  const { id, url } = await createAssistantLink(db, owner, input);
  return { id, token: url.split('/').at(-1)! };
}
const tokenFor = async (person: Actor) => (await linkFor(person)).token;

async function upload(token: string): Promise<string> {
  const request = new NextRequest(`${ADDRESS}/${token}/photos`, {
    method: 'POST',
    headers: { 'content-type': 'image/jpeg' },
    body: new Uint8Array(jpeg),
  });
  const response = await uploadRoute.POST(request, {
    params: Promise.resolve({ token }),
  });
  expect(response.status).toBe(200);
  const { photo }: { photo: string } = await response.json();
  return photo;
}

type Answer = {
  text: string;
  isError?: true;
  data: Record<string, unknown> & { draft: string; summary: string };
};
async function rpc(token: string, method: string, params?: unknown) {
  const request = new NextRequest(`${ADDRESS}/${token}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const response = await pathRoute.POST(request, { params: Promise.resolve({ token }) });
  expect(response.status).toBe(200);
  return (await response.json()).result;
}
async function call(token: string, name: string, args: unknown): Promise<Answer> {
  const result = await rpc(token, 'tools/call', { name, arguments: args });
  const { content, isError, structuredContent: data } = result;
  return { text: content[0].text, isError, data };
}
async function refusal(token: string, name: string, args: unknown): Promise<string> {
  const { text, isError, data } = await call(token, name, args);
  expect(isError, text).toBe(true);
  expect(data).toBeUndefined();
  return text;
}
async function done(token: string, name: string, args: unknown): Promise<Answer> {
  const answer = await call(token, name, args);
  expect(answer.isError, answer.text).toBeUndefined();
  return answer;
}
const prepare = async (
  token: string,
  args: { changes: unknown[]; billPhotos?: string[] }
) => (await done(token, 'prepare', args)).data;
const save = (token: string, draft: string) => done(token, 'save', { draft });

async function instructions(token: string, isBearer = false): Promise<string> {
  const headers = isBearer ? { authorization: `Bearer ${token}` } : undefined;
  const request = new NextRequest(isBearer ? ADDRESS : `${ADDRESS}/${token}`, {
    headers,
  });
  const response = isBearer
    ? await headerRoute.GET(request)
    : await pathRoute.GET(request, { params: Promise.resolve({ token }) });
  return response.text();
}

const STOCK = {
  ...{ type: 'stock', newMedicine: { name: 'Paracetamol 500' }, batchNo: 'PCM123' },
  ...{ expiry: '02/2098', packSize: 15, packMrp: 32.5, packs: 10 },
};
const PRICE = { type: 'price', list: 'opd', name: 'Dressing', price: 100 };
const prescription = (patientNo: string, ids: string[], writtenOn?: string) => ({
  ...{ type: 'prescription', patientNo, photos: ids, writtenOn },
});
const registered = (name = 'Lakshmi Registered') =>
  createPatient(db, front, { name, sex: 'female', birth: { years: 61 } });

const NOT_THERE =
  'a photo is not there. An upload is kept for 60 minutes and belongs to the link that sent it. Upload it again. Nothing was prepared.';
const GONE =
  'A photo of this draft is no longer there. Upload it again and call prepare again. Nothing was saved.';
const TWICE = 'A photo is named twice. Name each photo once. Nothing was prepared.';

const keptCount = () => db.$count(photos, isNotNull(photos.kind));
const COUNTED = { medicines, stockMovements, services, patients, auditLog };
/** How many rows there are of what a save writes. */
async function rowCounts() {
  const counts: Record<string, number> = { kept: await keptCount() };
  for (const [name, table] of Object.entries(COUNTED)) {
    counts[name] = await db.$count(table);
  }
  return counts;
}
const lastLogged = async () =>
  (await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(1))[0];

test('the bill photos of a delivery are kept by save, and only by save', async () => {
  const { id: linkId, token } = await linkFor(pharm);
  const [second, first] = [await upload(token), await upload(token)];
  // Almost over: the draft must hold them for as long as it can be saved.
  await db.update(photos).set({ expiresAt: new Date(Date.now() + 60_000) });
  const before = await rowCounts();
  // The id as an assistant may write it.
  const args = { changes: [STOCK], billPhotos: [first.toUpperCase(), second] };
  const { draft, summary } = await prepare(token, args);
  expect(summary).toMatch(
    /\n\nStock\n1\. NEW Paracetamol 500: .*\nPhotos of the supplier's bill, kept with this delivery: 2$/
  );
  expect(await rowCounts()).toEqual(before);
  const [held] = await db.select().from(assistantDrafts);
  const expiry = await db.select({ at: photos.expiresAt }).from(photos);
  expect(expiry).toEqual([{ at: held!.expiresAt }, { at: held!.expiresAt }]);

  const saved = await save(token, draft);
  expect(saved.text).toMatch(/\nPhotos of the supplier's bill kept: 2$/);
  expect(saved.data).toMatchObject({ billPhotos: 2, prescriptions: [] });
  // The delivery is that of the stock, and the pages are in the order of the call.
  const [movement] = await db.select().from(stockMovements);
  const kept = await deliveryPhotos(db, pharm, movement!.requestId!);
  expect(kept).toMatchObject([
    { id: first, kind: 'supplier_bill', sentBy: pharm.name, linkLabel: 'Helper' },
    { id: second },
  ]);
  expect(await lastLogged()).toMatchObject({
    ...{ action: 'photo.add', userId: pharm.id, assistantLinkId: linkId },
    detail: { kind: 'supplier_bill', photos: 2, deliveryId: draft },
  });

  const after = await rowCounts();
  const again = await save(token, draft);
  expect(again.data).toEqual(saved.data);
  expect(await rowCounts()).toEqual(after);
});

test('bill photos need stock changes and the right to add stock', async () => {
  const all = await tokenFor(owner);
  const billPhotos = [await upload(all)];
  expect(await refusal(all, 'prepare', { changes: [PRICE], billPhotos })).toBe(
    'billPhotos go with stock changes in the same prepare. Nothing was prepared.'
  );
  const desk = await tokenFor(front);
  const { uhid } = await registered();
  const [bill, page] = [await upload(desk), await upload(desk)];
  const notAllowed = (person: Actor, what: string) =>
    `This link cannot add ${what}: ${person.name} may not do that in the app.`;
  expect(
    await refusal(desk, 'prepare', {
      ...{ changes: [prescription(uhid, [page])], billPhotos: [bill] },
    })
  ).toBe(notAllowed(front, 'medicines and stock'));

  // And at the time of the save.
  const mover = await makeActor(db, 'pharmacy');
  const token = await tokenFor(mover);
  const ids = [await upload(token), await upload(token)];
  const { draft } = await prepare(token, {
    ...{ changes: [STOCK, prescription(uhid, [ids[1]!])], billPhotos: [ids[0]!] },
  });
  await db.update(users).set({ role: 'front_desk' }).where(eq(users.id, mover.id));
  expect(await refusal(token, 'save', { draft })).toBe(
    notAllowed(mover, 'medicines and stock')
  );
  expect(await keptCount()).toBe(0);

  const propertiesOf = async (link: string) => {
    const { tools } = await rpc(link, 'tools/list');
    const { inputSchema } = tools.find(
      ({ name }: { name: string }) => name === 'prepare'
    );
    return [Object.keys(inputSchema.properties).toSorted(), inputSchema.required];
  };
  expect(await propertiesOf(all)).toEqual([
    ['billPhotos', 'changes', 'supplier'],
    ['changes'],
  ]);
  expect(await propertiesOf(desk)).toEqual([['changes'], ['changes']]);
});

test('a photo is named once in a call', async () => {
  const token = await tokenFor(pharm);
  const { uhid } = await registered();
  const [id, other] = [await upload(token), await upload(token)] as const;
  for (const args of [
    { changes: [STOCK], billPhotos: [id, id.toUpperCase()] },
    { changes: [prescription(uhid, [id, id])] },
    { changes: [STOCK, prescription(uhid, [id])], billPhotos: [other, id] },
    { changes: [prescription(uhid, [id]), prescription(uhid, [other, id])] },
  ]) {
    expect(await refusal(token, 'prepare', args)).toBe(TWICE);
  }
  expect(await db.$count(assistantDrafts)).toBe(0);
});

test("another link's photo, an unknown one and a kept one are the same: not there", async () => {
  const token = await tokenFor(pharm);
  const { uhid } = await registered();
  const kept = await upload(token);
  const { draft } = await prepare(token, { changes: [STOCK], billPhotos: [kept] });
  await save(token, draft);
  const expired = await upload(token);
  await db
    .update(photos)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(photos.id, expired));
  const good = await upload(token);
  const drafts = await db.$count(assistantDrafts);
  const stock = { ...STOCK, newMedicine: { name: 'Zinc 20' } };
  for (const id of [await upload(await tokenFor(pharm)), randomUUID(), kept, expired]) {
    const args = { changes: [stock], billPhotos: [good, id] };
    expect(await refusal(token, 'prepare', args)).toBe(`billPhotos: ${NOT_THERE}`);
    // The same whether or not there is a patient with the number.
    for (const patientNo of [uhid, '999999']) {
      const changes = [stock, prescription(patientNo, [good, id])];
      expect(await refusal(token, 'prepare', { changes })).toBe(
        `Change 2 (prescription): ${NOT_THERE}`
      );
    }
  }
  expect(await db.$count(assistantDrafts)).toBe(drafts);
  // Nothing of the refused calls holds the good one.
  const isGood = eq(photos.id, good);
  expect(await db.select({ of: photos.draftId }).from(photos).where(isGood)).toEqual([
    { of: null },
  ]);
});

test('a save whose photo has gone saves nothing of the draft', async () => {
  const token = await tokenFor(owner);
  const { id: patientId, uhid } = await registered();
  for (const gone of [0, 1, 2]) {
    const ids = [await upload(token), await upload(token), await upload(token)] as const;
    const { draft } = await prepare(token, {
      changes: [
        ...[STOCK, PRICE, prescription(uhid, [ids[1]])],
        prescription(uhid, [ids[2]], '2026-02-28'),
      ],
      billPhotos: [ids[0]],
    });
    await db.delete(photos).where(eq(photos.id, ids[gone]!));
    const before = await rowCounts();
    expect(await refusal(token, 'save', { draft })).toBe(GONE);
    expect(await rowCounts()).toEqual(before);
  }
  expect(await patientPrescriptions(db, owner, patientId)).toEqual([]);
});

test('a prescription is kept on the file of the patient whose number is given, and the summary names them', async () => {
  const { id: linkId, token } = await linkFor(front);
  const { id: patientId, uhid } = await registered();
  await registered('Someone Else');
  const digits = uhid.split('-')[1]!;
  const typed = [uhid, ` ${uhid.toLowerCase()} `, digits, String(Number(digits))];
  for (const [index, patientNo] of typed.entries()) {
    const [second, first] = [await upload(token), await upload(token)];
    const changes = [
      prescription(patientNo, [first, second]),
      prescription(patientNo, [await upload(token)], '2026-02-28'),
    ];
    const before = await rowCounts();
    const { draft, summary } = await prepare(token, { changes });
    expect(summary).toBe(
      `Nothing is saved yet. Show all of this to the person and ask: "Save this?"

Prescription photos
1. ${uhid}, Lakshmi Registered: prescription dated ${istDate()}, 2 photos. Check that this is the right patient.
2. ${uhid}, Lakshmi Registered: prescription dated 2026-02-28, 1 photo. Check that this is the right patient.`
    );
    expect(await rowCounts()).toEqual(before);
    const { text, data } = await save(token, draft);
    expect(text).toBe(
      `Saved.\nPrescriptions kept: ${uhid} (2 photos); ${uhid} (1 photo)`
    );
    expect(data).toMatchObject({
      billPhotos: 0,
      prescriptions: [
        { patientNo: uhid, photos: 2 },
        { patientNo: uhid, photos: 1 },
      ],
    });
    const kept = await patientPrescriptions(db, front, patientId);
    expect(kept).toHaveLength(3 * (index + 1));
    expect(kept.filter(({ groupId }) => groupId === draft)).toMatchObject([
      { id: first, writtenOn: istDate(), sentBy: front.name },
      { id: second, writtenOn: istDate() },
      { writtenOn: '2026-02-28' },
    ]);
  }
  expect(await lastLogged()).toMatchObject({
    ...{ action: 'photo.add', entity: 'patient', entityId: patientId },
    ...{ userId: front.id, assistantLinkId: linkId },
    detail: { kind: 'prescription', photos: 1, writtenOn: '2026-02-28' },
  });
});

test('an unknown patient number is refused, and no refusal has a name', async () => {
  const { id: linkId, token } = await linkFor(owner);
  const { uhid, name, phone } = await createPatient(db, front, {
    ...{ name: 'Lakshmi Registered', sex: 'female', birth: { years: 61 } },
    phone: '9800000077',
  });
  const id = await upload(token);
  const said: string[] = [];
  const refuse = async (...changes: unknown[]) => {
    const text = await refusal(token, 'prepare', { changes });
    said.push(text);
    return text;
  };
  // A name, a phone number or a part of the number finds nobody.
  for (const patientNo of [
    '999999',
    'TST-999999',
    name,
    phone!,
    uhid.slice(0, -1),
    '%',
  ]) {
    expect(await refuse(prescription(patientNo, [id]))).toBe(
      "Change 1 (prescription): No patient has this number. Ask the person to read it from the patient's card or a receipt. Nothing was prepared."
    );
  }
  const good = prescription(uhid, [id]);
  const other = await upload(token);
  await refuse(good, prescription('999999', [other]));
  await refuse(good, prescription(uhid, [other], '2999-01-01'));
  await refuse(good, prescription(uhid, [randomUUID()]));
  await refuse(good, { type: 'price', id: 999_999, price: 5 });
  await db.insert(assistantDrafts).values({
    ...{ id: randomUUID(), linkId, items: 1, patients: 100, lookAlikes: [] },
    expiresAt: new Date(),
  });
  await refuse(good);
  expect(said.join()).not.toMatch(/Lakshmi|Registered/);

  await db.update(assistantDrafts).set({ patients: 0 });
  const { draft } = await prepare(token, { changes: [good] });
  await db.delete(photos).where(eq(photos.id, id));
  expect(await refusal(token, 'save', { draft })).toBe(GONE);
});

test('two prescriptions of one patient and date in one prepare are refused, once both are found', async () => {
  const token = await tokenFor(front);
  const { uhid } = await registered();
  const other = await registered('Someone Else');
  const [first, second] = [await upload(token), await upload(token)] as const;
  const digits = uhid.split('-')[1]!;
  // Two ways to write the number, and today left out or written.
  const pair = (photo: string, patientNo = digits) => ({
    changes: [prescription(uhid, [first]), prescription(patientNo, [photo], istDate())],
  });
  const same =
    'Change 2 (prescription): Change 1 has the same patient and date. Put the pages of one prescription together, or prepare and save them one after the other. Nothing was prepared.';
  expect(await refusal(token, 'prepare', pair(second))).toBe(same);
  expect(await db.$count(assistantDrafts)).toBe(0);
  // Without its photos a link does not learn that two numbers are one patient's.
  expect(await refusal(token, 'prepare', pair(randomUUID()))).toBe(
    `Change 2 (prescription): ${NOT_THERE}`
  );
  await prepare(token, pair(second, other.uhid));
});

test('a prescription counts as a patient checked: 100 in 24 hours with the new patients', async () => {
  const { id: linkId, token } = await linkFor(front);
  const { uhid } = await registered();
  await db.insert(assistantDrafts).values({
    ...{ id: randomUUID(), linkId, items: 1, patients: 98, lookAlikes: [] },
    expiresAt: new Date(),
  });
  const newPatient = { type: 'patient', name: 'Asha New', sex: 'female', ageYears: 34 };
  const [first, second] = [await upload(token), await upload(token)] as const;
  await prepare(token, { changes: [newPatient, prescription(uhid, [first])] });
  const [newest] = await db
    .select()
    .from(assistantDrafts)
    .orderBy(desc(assistantDrafts.createdAt));
  expect(newest).toMatchObject({ items: 2, patients: 2 });
  const changes = [prescription(uhid, [second])];
  expect(await refusal(token, 'prepare', { changes })).toBe(
    'This link has checked 100 patients in 24 hours, the most it may. Do the others in the app.'
  );
});

test('at most 10 prescriptions of 4 photos fit in one prepare, and 8 photos of a bill', async () => {
  const token = await tokenFor(pharm);
  const ids = (count: number) => Array.from({ length: count }, () => randomUUID());
  const eleven = Array.from({ length: 11 }, () => prescription('1', ids(1)));
  expect(await refusal(token, 'prepare', { changes: eleven })).toBe(
    'At most 10 prescriptions fit in one prepare. Nothing was prepared.'
  );
  expect(
    await refusal(token, 'prepare', { changes: [prescription('1', ids(5))] })
  ).toMatch(/^Change 1, photos: /);
  expect(
    await refusal(token, 'prepare', { changes: [STOCK], billPhotos: ids(9) })
  ).toMatch(/^billPhotos: /);
});

test('a prescription dated tomorrow is refused', async () => {
  const token = await tokenFor(front);
  const { uhid } = await registered();
  const photo = await upload(token);
  const tomorrow = istDate(new Date(Date.now() + DAY));
  for (const writtenOn of [tomorrow, '2026-02-30', '1999-12-31']) {
    const changes = [prescription(uhid, [photo], writtenOn)];
    expect(await refusal(token, 'prepare', { changes })).toBe(
      'Change 1 (prescription): The date must be a day up to today, as YYYY-MM-DD. Nothing was prepared.'
    );
  }
  for (const writtenOn of [istDate(), '2000-01-01']) {
    await prepare(token, { changes: [prescription(uhid, [photo], writtenOn)] });
  }
  const changes = [prescription(uhid, [photo], '1 March 2026')];
  expect(await refusal(token, 'prepare', { changes })).toBe(
    'Change 1, writtenOn: must be YYYY-MM-DD.\nNothing was prepared.'
  );
});

test('no answer of a link has a photo, and what is kept of a saved draft has no name', async () => {
  const token = await tokenFor(owner);
  const { id: patientId, uhid } = await registered();
  const [bill, page] = [await upload(token), await upload(token)] as const;
  const args = { changes: [STOCK, prescription(uhid, [page])], billPhotos: [bill] };
  const prepared = await done(token, 'prepare', args);
  const draftRow = async () => JSON.stringify(await db.select().from(assistantDrafts));
  expect(await draftRow()).toContain(uhid);
  expect(await draftRow()).not.toMatch(/Lakshmi|Registered/);
  const saved = await save(token, prepared.data.draft);
  const again = await save(token, prepared.data.draft);
  expect(await draftRow()).not.toMatch(/Lakshmi|Registered/);
  expect(JSON.stringify([saved, again])).not.toMatch(/Lakshmi|Registered/);

  const { tools } = await rpc(token, 'tools/list');
  expect(tools.map(({ name }: { name: string }) => name)).toEqual([
    ...['find_medicines', 'list_doctors', 'list_prices', 'prepare', 'save'],
  ]);
  const answers = [
    ...[prepared, saved, again],
    await done(token, 'find_medicines', { query: 'para' }),
  ];
  const said = JSON.stringify(answers);
  for (const trace of [bill, page, 'webp', 'base64']) expect(said).not.toContain(trace);
  // The owner can still remove it, whatever the link has saved.
  await removePhoto(db, owner, page);
  expect(await patientPrescriptions(db, owner, patientId)).toEqual([]);
});

test('the instructions tell about voice notes, video and the photos the app keeps, and to say so when it cannot hear one or pass a file on', async () => {
  const [all, desk] = [await tokenFor(owner), await tokenFor(front)];
  const text = await instructions(all);
  for (const part of [
    "1. Take in what the person sent: a photo (a supplier's bill, a medicine strip, a price list, a doctor's board, a registration form, a prescription), a voice note, a video, a document or a message.",
    'Listen to the whole voice note and watch the whole video, with its sound. If you cannot hear or watch it, say so and ask for a photo or a typed message.',
    'Before prepare, repeat every batch number, date and amount to the person.',
    'Nothing of a voice note or a video is kept in the app, only the changes.',
    'If you cannot send the file itself, tell the person: the changes can be saved without the photo. Never put a description in its place.',
    "curl -s '<this link>/photos' -H 'Content-Type: image/jpeg' --data-binary @bill.jpg",
    'You never get a photo back.',
    'name its id in billPhotos.',
    'Do not type out what the prescription says: the app keeps the photo only.',
    'reads nothing of a patient but the name, for a patient number you give with a prescription',
  ]) {
    expect(text).toContain(part);
  }
  expect(text).not.toContain(all);

  const ofDesk = await instructions(desk);
  expect(ofDesk).toContain('Voice notes and video\n');
  expect(ofDesk).toContain('Photos the app keeps\n');
  expect(ofDesk).toContain('Prescription photos\n');
  expect(ofDesk).not.toContain('billPhotos');

  const about = { clinicName: 'Test Clinic', personName: 'Asha', via: 'path' } as const;
  const withoutPatients = linkInstructions({ ...about, areas: ['stock'] });
  expect(withoutPatients).toContain(
    'It cannot make or change bills or payments, cannot read patient records, and cannot remove'
  );
  expect(withoutPatients).not.toContain('a patient number you give');

  const byHeader = await instructions(all, true);
  expect(byHeader).toContain(
    "curl -s '<this endpoint>/photos' -H 'Authorization: Bearer <your token>' -H 'Content-Type: image/jpeg' --data-binary @bill.jpg"
  );
  expect(connectMessage('https://clinic.example/x', 'Test Clinic')).toContain(
    'When I send a photo, a voice note, a video or a message with medicines, doctors, prices, new patients or a prescription, take in what it says, show me what you understood, and save it there only after I say yes.'
  );
});
