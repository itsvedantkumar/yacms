import { randomUUID } from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { countPrescriptions, savePrescription } from '@/app/(app)/patients/[id]/actions';
import type { ActionState } from '@/auth/action';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { auditLog, photos } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { PAGE_BYTES } from '@/domain/photo-limits';
import { createAssistantLink, openLink } from '@/services/assistant-links';
import {
  addPrescription,
  patientPrescriptions,
  readPhoto,
  storeUpload,
} from '@/services/photos';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor, makePatient } from '../helpers/fixtures';

const session = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock('@/auth/session', async (original) => ({
  ...(await original<object>()),
  ...session,
}));
const client = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@/db/client', () => client);
const cache = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/cache', () => cache);

const testOnServer = test.runIf(process.env.TEST_DATABASE_URL);
const IDLE: ActionState = { ok: false };
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TODAY = istDate();
const TOMORROW = istDate(new Date(Date.now() + 24 * HOUR));

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let patientId: number;
let jpeg: Buffer;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  jpeg = await blank(40, 30).jpeg().toBuffer();
});
beforeEach(async () => {
  client.getDb.mockReset().mockResolvedValue(db);
  session.requireUser.mockReset();
  cache.refresh.mockReset();
  await db.execute(sql`truncate photos, assistant_links, audit_log cascade`);
  front = await makeActor(db, 'front_desk');
  patientId = (await makePatient(db, { createdBy: front.id })).id;
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => testDb.close());

const blank = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#ddeeff' } });

const draft = (pages = [jpeg]) => ({
  ...{ requestId: randomUUID(), patientId, writtenOn: TODAY, pages },
});
const add = (pages = [jpeg], now?: Date) => addPrescription(db, front, draft(pages), now);
const stored = () => db.$count(photos);

const file = (bytes: Uint8Array) =>
  new File([new Uint8Array(bytes)], 'blob', { type: 'image/jpeg' });
const form = (changes: object = {}) => ({
  ...{ requestId: randomUUID(), patientId, writtenOn: TODAY, pages: [file(jpeg)] },
  ...changes,
});
const as = (actor: Actor) => session.requireUser.mockResolvedValue(actor);

test('a prescription photographed on the page is kept on that patient, its pages in order, upright, small and without the place it was taken', async () => {
  // As a phone held upright stores it: lying on its side, with a note to turn it.
  const phonePhoto = await blank(4000, 3000)
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '28/1 36/1 50/1' } })
    .toBuffer();
  const second = await blank(50, 20).png().toBuffer();
  as(front);
  const pages = [file(phonePhoto), file(second)];
  const input = form({ writtenOn: '2026-12-01', pages });
  expect(await savePrescription(IDLE, input)).toEqual({ ok: true });
  expect(cache.refresh).toHaveBeenCalledOnce();

  const kept = await db.select().from(photos).orderBy(asc(photos.page));
  const same = {
    ...{ kind: 'prescription', patientId, writtenOn: '2026-12-01' },
    ...{ draftId: input.requestId, createdBy: front.id },
    ...{ linkId: null, expiresAt: null, deliveryId: null },
  };
  expect(kept).toMatchObject([
    { ...same, page: 1, width: 1350, height: 1800 },
    { ...same, page: 2, width: 50, height: 20 },
  ]);
  for (const { id, bytes } of kept) {
    const { content } = await readPhoto(db, front, id);
    expect(content.length).toBe(bytes);
    const facts = await sharp(content).metadata();
    expect(facts.format).toBe('webp');
    expect([facts.exif, facts.xmp, facts.orientation]).toEqual(Array(3).fill(undefined));
  }
  expect(await db.select().from(auditLog)).toMatchObject([
    {
      ...{ action: 'photo.add', entity: 'patient', entityId: patientId },
      userId: front.id,
      detail: { kind: 'prescription', photos: 2, writtenOn: '2026-12-01' },
    },
  ]);
  expect(await countPrescriptions(IDLE, { patientId })).toEqual({
    ...{ ok: true, data: { photos: 2 } },
  });
});

test('sent twice it is kept once', async () => {
  const input = draft([jpeg, jpeg]);
  await addPrescription(db, front, input);
  await addPrescription(db, front, input);
  expect(await stored()).toBe(2);
  expect(await db.$count(auditLog)).toBe(1);
  // Also when the first one filled the room.
  vi.stubEnv('PHOTO_STORAGE_MB', '0');
  await expect(addPrescription(db, front, input)).resolves.toBeUndefined();
  // Something else of the same day is another prescription.
  vi.unstubAllEnvs();
  await add();
  expect(await stored()).toBe(3);
});

test('of two prescriptions of one day the last one added comes first, its pages together', async () => {
  const start = Date.now();
  const [first, second] = [draft([jpeg, jpeg]), draft([jpeg, jpeg])];
  await addPrescription(db, front, first, new Date(start));
  await addPrescription(db, front, second, new Date(start + MINUTE));
  const listed = await patientPrescriptions(db, front, patientId);
  expect(listed.map(({ groupId }) => groupId)).toEqual([
    ...[second.requestId, second.requestId, first.requestId, first.requestId],
  ]);
});

testOnServer('sent twice at the same moment it is kept once', async () => {
  // Slow to open, so that all of them have looked before the first is kept.
  const large = await blank(6000, 6000).jpeg().toBuffer();
  const input = draft([large, large]);
  await Promise.all(Array.from({ length: 5 }, () => addPrescription(db, front, input)));
  expect(await stored()).toBe(2);
  expect(await db.$count(auditLog)).toBe(1);
});

test('when one of four pages cannot be read, none is kept', async () => {
  const broken = jpeg.subarray(0, 40);
  await expect(add([jpeg, jpeg, broken, jpeg])).rejects.toThrow(
    'The app cannot read this photo. Send it again as a JPEG.'
  );
  expect([await stored(), await db.$count(auditLog)]).toEqual([0, 0]);
});

test('a file that is no photo, no page, a fifth page, a page over 1,000,000 bytes, a day after today and an unknown patient are refused, each with its reason', async () => {
  as(front);
  // What follows the end of a JPEG does not matter.
  const padded = (size: number) => file(Buffer.concat([jpeg], size));
  const wordsFor = async (changes: object) => {
    const { ok, message, fieldErrors } = await savePrescription(IDLE, form(changes));
    expect(ok).toBe(false);
    return fieldErrors ?? message;
  };
  const notPhoto = 'This file cannot be opened as a photo. Choose a JPEG or PNG.';
  const pdf = file(Buffer.from('%PDF-1.7\n1 0 obj'));
  expect(await wordsFor({ pages: [file(jpeg), pdf] })).toBe(notPhoto);
  expect(await wordsFor({ pages: [file(Buffer.alloc(0))] })).toBe(notPhoto);
  expect(await wordsFor({ pages: [] })).toEqual({ pages: 'Add a photo.' });
  expect(await wordsFor({ pages: Array(5).fill(file(jpeg)) })).toEqual({
    pages: 'At most 4 pages.',
  });
  expect(await wordsFor({ pages: [padded(PAGE_BYTES + 1)] })).toEqual({
    'pages.0': 'This photo is too large.',
  });
  for (const writtenOn of [TOMORROW, '1999-12-31', '2026-02-30', '']) {
    expect(await wordsFor({ writtenOn })).toEqual({
      writtenOn: 'Choose a day up to today.',
    });
  }
  expect(await wordsFor({ patientId: 2_000_000_000 })).toBe('Patient not found.');
  expect(await stored()).toBe(0);
  expect(cache.refresh).not.toHaveBeenCalled();

  const input = form({ pages: [padded(PAGE_BYTES)], writtenOn: '2000-01-01' });
  expect(await savePrescription(IDLE, input)).toEqual({ ok: true });
});

test('when the room is full nothing is kept', async () => {
  await add();
  const [{ bytes }] = (await db.select({ bytes: photos.bytes }).from(photos)) as [
    { bytes: number },
  ];
  const fill = (used: number) => db.update(photos).set({ bytes: used });
  const full =
    'There is no space left for photos. Nothing was saved. The owner can remove old ones.';
  vi.stubEnv('PHOTO_STORAGE_MB', '1');
  // Room for one more page and not for two.
  await fill(1_000_000 - 2 * bytes + 1);
  await expect(add([jpeg, jpeg])).rejects.toThrow(full);
  expect(await stored()).toBe(1);
  await fill(1_000_000 - 2 * bytes);
  await add([jpeg, jpeg]);
  await expect(add()).rejects.toThrow(full);
  expect(await stored()).toBe(3);
});

test('an upload of a link that expired gives its room back', async () => {
  const { url } = await createAssistantLink(db, owner, {
    ...{ userId: front.id, label: 'Helper' },
  });
  const opened = await openLink(db, url.split('/').at(-1)!);
  if (opened === null || typeof opened === 'string') throw new Error('No link');
  await storeUpload(db, opened.link, jpeg, new Date(Date.now() - 2 * HOUR));
  await db.update(photos).set({ bytes: 1_000_000 });
  vi.stubEnv('PHOTO_STORAGE_MB', '1');
  await add();
  expect(await db.$count(photos, eq(photos.patientId, patientId))).toBe(1);
});

test('a login adds 100 photos an hour and 300 in 24 hours; photos of a link do not count', async () => {
  const { url } = await createAssistantLink(db, owner, {
    ...{ userId: front.id, label: 'Helper' },
  });
  const opened = await openLink(db, url.split('/').at(-1)!);
  if (opened === null || typeof opened === 'string') throw new Error('No link');
  const start = Date.now();
  const at = (ms: number, count: number) =>
    add(Array<Buffer>(count).fill(jpeg), new Date(start + ms));
  const hundred = async (ms: number) => {
    for (let i = 0; i < 25; i++) await at(ms, 4);
  };
  await storeUpload(db, opened.link, jpeg, new Date(start));

  for (let i = 0; i < 24; i++) await at(0, 4);
  await at(0, 3);
  const thisHour = 'Too many photos in the last hour. Wait a little and try again.';
  // One more fits, two do not.
  await expect(at(0, 2)).rejects.toThrow(thisHour);
  await at(0, 1);
  await expect(at(59 * MINUTE, 1)).rejects.toThrow(thisHour);
  await expect(
    addPrescription(db, owner, draft(), new Date(start))
  ).resolves.toBeUndefined();
  await expect(storeUpload(db, opened.link, jpeg, new Date(start))).resolves.toBeTruthy();

  await hundred(61 * MINUTE);
  await hundred(122 * MINUTE);
  const thisDay = 'This login has added 300 photos in 24 hours, the most it may.';
  await expect(at(23 * HOUR, 1)).rejects.toThrow(thisDay);
  await expect(at(24 * HOUR + MINUTE, 1)).resolves.toBeUndefined();
}, 60_000);

test('a signed-out visitor is sent to the login and a login that may not open patients is refused; neither stores anything', async () => {
  session.requireUser.mockImplementation(async () => redirect('/login'));
  const toLogin = { digest: expect.stringContaining('/login') };
  await expect(savePrescription(IDLE, form())).rejects.toMatchObject(toLogin);
  await expect(countPrescriptions(IDLE, { patientId })).rejects.toMatchObject(toLogin);
  expect(client.getDb).not.toHaveBeenCalled();

  const doctor = await makeActor(db, 'doctor');
  as(doctor);
  const refused = { ok: false, message: 'You are not allowed to do this.' };
  expect(await savePrescription(IDLE, form())).toEqual(refused);
  expect(await countPrescriptions(IDLE, { patientId })).toEqual(refused);
  await expect(addPrescription(db, doctor, draft())).rejects.toThrow('not allowed');
  expect(await stored()).toBe(0);
});

test('the public demo takes no photo', async () => {
  vi.stubEnv('DEMO_PUBLIC', '1');
  as(front);
  expect(await savePrescription(IDLE, form())).toEqual({
    ...{ ok: false, message: 'This is switched off in the public demo.' },
  });
  expect(await stored()).toBe(0);
});
