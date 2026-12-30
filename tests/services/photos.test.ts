import { randomUUID } from 'node:crypto';
import { eq, isNotNull, sql } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import * as pathRoute from '@/app/api/assistant/[token]/photos/route';
import * as headerRoute from '@/app/api/assistant/photos/route';
import * as areas from '@/assistant/areas';
import type { Actor } from '@/auth/permissions';
import { type Db, getDb } from '@/db/client';
import { auditLog, photos } from '@/db/schema';
import { shrinkPhoto } from '@/domain/photo-image';
import {
  createAssistantLink,
  type OpenedLink,
  openLink,
  revokeAssistantLink,
} from '@/services/assistant-links';
import {
  cleanUploads,
  deliveryPhotos,
  holdPhotos,
  keepBillPhotos,
  keepPrescription,
  patientPrescriptions,
  photoRoom,
  readPhoto,
  removePhoto,
  storeUpload,
} from '@/services/photos';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor, makePatient } from '../helpers/fixtures';

vi.mock('@/db/client', () => ({ getDb: vi.fn() }));
vi.mock('@/domain/photo-image', async (original) => {
  const real = await original<{ shrinkPhoto: typeof shrinkPhoto }>();
  return { ...real, shrinkPhoto: vi.fn(real.shrinkPhoto) };
});
vi.mock('@/assistant/areas', async (original) => {
  const real = await original<typeof areas>();
  return { ...real, linkAreas: vi.fn(real.linkAreas) };
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const LIMIT = 4_000_000;

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let lab: Actor;
let doctor: Actor;
let jpeg: Buffer;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  pharm = await makeActor(db, 'pharmacy');
  lab = await makeActor(db, 'lab');
  doctor = await makeActor(db, 'doctor');
  jpeg = await blank(40, 30).jpeg().toBuffer();
});
beforeEach(async () => {
  vi.mocked(getDb).mockReset().mockResolvedValue(db);
  await db.execute(sql`truncate assistant_links, audit_log cascade`);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => testDb.close());

const blank = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: '#ddeeff' },
    limitInputPixels: false,
  });

async function linkFor(person: Actor) {
  const { url } = await createAssistantLink(db, owner, {
    ...{ userId: person.id, label: 'Helper' },
  });
  const token = url.split('/').at(-1)!;
  const result = await openLink(db, token);
  if (result === null || typeof result === 'string') throw new Error(`Got ${result}`);
  return { token, link: result.link };
}

type Send = {
  body?: Buffer | ReadableStream<Uint8Array>;
  headers?: Record<string, string>;
  /** The token goes into the `Authorization` header instead of the address. */
  isBearer?: boolean;
};
type Sent = { status: number; response: Response; json: { photo: string } };
async function send(
  token: string,
  { body = jpeg, headers = {}, isBearer }: Send = {}
): Promise<Sent> {
  const path = isBearer ? 'photos' : `${token}/photos`;
  const request = new NextRequest(`http://localhost:3000/api/assistant/${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'image/jpeg',
      ...(isBearer && { authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: body instanceof ReadableStream ? body : new Uint8Array(body),
    duplex: 'half',
  });
  const response = isBearer
    ? await headerRoute.POST(request)
    : await pathRoute.POST(request, { params: Promise.resolve({ token }) });
  const { status } = response;
  return { status, response, json: await response.json() };
}

const upload = async (link: OpenedLink, now?: Date) =>
  (await storeUpload(db, link, jpeg, now)).id;
/** Without the photo itself. */
const rowOf = async (id: string) =>
  (
    await db
      .select({
        ...{ kind: photos.kind, bytes: photos.bytes, expiresAt: photos.expiresAt },
        stored: sql<number>`length(${photos.content})`,
      })
      .from(photos)
      .where(eq(photos.id, id))
  )[0];

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * MINUTE);
const hold = (link: OpenedLink, draftId: string, ids: string[], until = inMinutes(30)) =>
  db.transaction((tx) => holdPhotos(tx, link, draftId, ids, until));
/** Bill photos kept with a new delivery. */
async function keptBill(link: OpenedLink, count = 1) {
  const draftId = randomUUID();
  const ids: string[] = [];
  // Not in the order they were sent: the order they are named in is that of the pages.
  for (let i = 0; i < count; i++) ids.unshift(await upload(link));
  expect(await hold(link, draftId, ids)).toEqual([]);
  expect(
    await db.transaction((tx) => keepBillPhotos(tx, link.actor, { draftId, ids }))
  ).toBe(true);
  return { deliveryId: draftId, ids };
}
async function keptPrescription(link: OpenedLink, patientId: number, writtenOn: string) {
  const draftId = randomUUID();
  const ids = [await upload(link)];
  await hold(link, draftId, ids);
  const kept = await db.transaction((tx) =>
    keepPrescription(tx, link.actor, { draftId, patientId, writtenOn, ids })
  );
  expect(kept).toBe(true);
  return { id: ids[0]!, draftId };
}

const NOT_A_PHOTO =
  'Send a photo as JPEG, PNG or WebP. Turn a PDF page or a HEIC photo into a JPEG first.';
const FULL =
  'The room for photos in the clinic app is full. This photo was not kept. Save the changes without it and tell the owner.';
const THIS_HOUR = 'Too many photos in the last hour. Wait a little and try again.';
const THIS_DAY = 'This link has sent 100 photos in 24 hours, the most it may.';

test('a photo is made smaller, loses its location and is kept as WebP', async () => {
  const { token, link } = await linkFor(pharm);
  // As a phone held upright stores it: lying on its side, with a note to turn it.
  const body = await blank(4000, 3000)
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '28/1 36/1 50/1' } })
    .toBuffer();
  expect((await sharp(body).metadata()).exif!.length).toBeGreaterThan(50);

  const { status, response, json } = await send(token, { body });
  expect([status, json]).toEqual([
    200,
    { photo: expect.stringMatching(/^[0-9a-f-]{36}$/), expiresInMinutes: 60 },
  ]);
  expect(response.headers.get('cache-control')).toBe('no-store');

  const draftId = randomUUID();
  await hold(link, draftId, [json.photo]);
  await db.transaction((tx) => keepBillPhotos(tx, pharm, { draftId, ids: [json.photo] }));
  const { content } = await readPhoto(db, pharm, json.photo);
  const stored = await sharp(content).metadata();
  expect(stored).toMatchObject({ format: 'webp', width: 1350, height: 1800 });
  expect([stored.exif, stored.xmp, stored.iptc, stored.orientation]).toEqual(
    Array(4).fill(undefined)
  );
  expect(await deliveryPhotos(db, pharm, draftId)).toMatchObject([
    { width: 1350, height: 1800, bytes: content.length },
  ]);
});

test('a small photo is not blown up, and PNG and WebP are photos too', async () => {
  const { token } = await linkFor(pharm);
  for (const body of [
    await blank(40, 30).png().toBuffer(),
    await blank(40, 30).webp().toBuffer(),
  ]) {
    const headers = { 'content-type': 'application/octet-stream' };
    expect((await send(token, { body, headers, isBearer: true })).status).toBe(200);
  }
  const sizes = await db.select({ w: photos.width, h: photos.height }).from(photos);
  expect(sizes).toEqual(Array(2).fill({ w: 40, h: 30 }));
});

test('what is not a JPEG, PNG or WebP is refused, whatever it calls itself', async () => {
  const { token } = await linkFor(pharm);
  const files = {
    pdf: Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj'),
    svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
    heic: Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic', 'latin1'),
    gif: await blank(9, 9).gif().toBuffer(),
    tiff: await blank(9, 9).tiff().toBuffer(),
    text: Buffer.from('Paracetamol 500, 10 packs'),
    sound: Buffer.from('RIFF\x24\0\0\0WAVEfmt ', 'latin1'),
  };
  for (const [name, body] of Object.entries(files)) {
    const { status, json } = await send(token, { body });
    expect([name, status, json]).toEqual([name, 415, { error: NOT_A_PHOTO }]);
  }
  const empty = await send(token, { body: Buffer.alloc(0) });
  expect([empty.status, empty.json]).toEqual([400, { error: 'empty' }]);
  const typed = await send(token, { headers: { 'content-type': 'application/pdf' } });
  expect([typed.status, typed.json]).toEqual([
    415,
    {
      error: 'expected image/jpeg, image/png, image/webp or application/octet-stream',
    },
  ]);
  // It begins like a photo and then is none.
  const broken = await send(token, { body: jpeg.subarray(0, 40) });
  expect([broken.status, broken.json]).toEqual([
    ...[400, { error: 'The app cannot read this photo. Send it again as a JPEG.' }],
  ]);
  expect(await db.$count(photos)).toBe(0);
});

test('a photo of more than 4,000,000 bytes is refused, with and without a length', async () => {
  const { token } = await linkFor(pharm);
  const tooLarge = [413, { error: 'too large: a photo may have 4,000,000 bytes' }];
  const told = await send(token, { headers: { 'content-length': String(LIMIT + 1) } });
  expect([told.status, told.json]).toEqual(tooLarge);
  const nonsense = await send(token, { headers: { 'content-length': '1e3' } });
  expect(nonsense.status).toBe(413);

  // Endless, and the app stops listening.
  let sent = 0;
  const cancelled = vi.fn();
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = new Uint8Array(100_000);
      if (sent === 0) chunk.set(jpeg.subarray(0, 100));
      sent += chunk.length;
      controller.enqueue(chunk);
    },
    cancel: cancelled,
  });
  const untold = await send(token, { body: endless });
  expect([untold.status, untold.json]).toEqual(tooLarge);
  expect(cancelled).toHaveBeenCalledOnce();
  expect(sent).toBeLessThan(LIMIT + 1_000_000);

  // To the byte: what follows the end of a JPEG does not matter.
  const padded = (size: number) => Buffer.concat([jpeg], size);
  expect((await send(token, { body: padded(LIMIT + 1) })).status).toBe(413);
  expect((await send(token, { body: padded(LIMIT) })).status).toBe(200);
});

test('a picture of too many pixels is refused before it is opened', async () => {
  const { token } = await linkFor(pharm);
  const png = (side: number) => blank(side, side).png().toBuffer();
  const bomb = await png(7_100);
  expect(bomb.length).toBeLessThan(LIMIT);
  // Nothing else is wrong with it.
  expect((await sharp(bomb, { limitInputPixels: false }).metadata()).width).toBe(7_100);
  const { status, json } = await send(token, { body: bomb });
  expect([status, json]).toEqual([
    ...[400, { error: 'The app cannot read this photo. Send it again as a JPEG.' }],
  ]);
  await expect(shrinkPhoto(await png(7_000))).resolves.toMatchObject({ width: 1800 });
});

test('an upload needs a link that may keep photos; a bad token gets the same 404; a web page and the public demo get nothing', async () => {
  const { token, link } = await linkFor(pharm);
  const outcome = async (sent: Promise<Sent>) => {
    const { status, json } = await sent;
    return [status, json];
  };
  const notFound = [404, { error: 'not found' }];
  for (const bad of ['A'.repeat(43), 'short', `${token}A`]) {
    expect(await outcome(send(bad))).toEqual(notFound);
    expect(await outcome(send(bad, { isBearer: true }))).toEqual(notFound);
  }
  for (const origin of ['https://evil.example', 'http://localhost:3000', 'null']) {
    expect(await outcome(send(token, { headers: { origin } }))).toEqual([
      ...[403, { error: 'bad origin' }],
    ]);
  }

  vi.mocked(areas.linkAreas).mockReturnValueOnce(['doctors', 'prices', 'patients']);
  expect(await outcome(send(token))).toEqual([
    ...[403, { error: 'This link cannot keep photos.' }],
  ]);

  vi.stubEnv('DEMO_PUBLIC', '1');
  expect(await outcome(send(token))).toEqual(notFound);
  vi.unstubAllEnvs();

  expect(await db.$count(photos)).toBe(0);
  expect((await send(token)).status).toBe(200);
  await revokeAssistantLink(db, owner, link);
  expect(await outcome(send(token))).toEqual(notFound);
});

test('an expired link is told so, and a failure tells and logs nothing of the link', async () => {
  const { token } = await linkFor(pharm);
  await db.execute(
    sql`update assistant_links set last_used_at = now() - interval '31 days'`
  );
  const request = new NextRequest(`http://localhost:3000/api/assistant/${token}/photos`, {
    method: 'POST',
    headers: { 'content-type': 'image/jpeg' },
    body: new Uint8Array(jpeg),
  });
  const expired = await pathRoute.POST(request, { params: Promise.resolve({ token }) });
  expect(expired.status).toBe(410);
  expect(await expired.text()).toMatch(/^This link expired after 30 days/);

  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  await db.execute(sql`update assistant_links set last_used_at = now()`);
  const brokenBody = new ReadableStream<Uint8Array>({
    pull: (controller) => controller.error(new Error(`Lost ${token}`)),
  });
  const lost = await send(token, { body: brokenBody });
  vi.mocked(getDb).mockRejectedValueOnce(new Error(`No answer to ${token}`));
  const down = await send(token);
  for (const { status, json } of [lost, down]) {
    expect([status, json]).toEqual([
      500,
      {
        error:
          'Something went wrong in the clinic app. Nothing was saved. Try again in a minute.',
      },
    ]);
  }
  expect(logged).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(logged.mock.calls)).not.toContain(token);
});

test('a link sends 40 photos an hour and 100 in 24 hours', async () => {
  const { link } = await linkFor(pharm);
  const start = Date.now();
  const at = (ms: number) => storeUpload(db, link, jpeg, new Date(start + ms));
  for (let i = 0; i < 35; i++) await at(0);
  // Side by side, so that with TEST_DATABASE_URL a lost count shows.
  const last = await Promise.allSettled(Array.from({ length: 11 }, () => at(0)));
  const refused = last.flatMap((one) => (one.status === 'rejected' ? [one.reason] : []));
  expect(refused.map(({ message, status }) => [message, status])).toEqual(
    Array(6).fill([THIS_HOUR, 429])
  );
  await expect(at(59 * MINUTE)).rejects.toThrow(THIS_HOUR);
  const { link: other } = await linkFor(pharm);
  await expect(storeUpload(db, other, jpeg)).resolves.toBeTruthy();

  // Nothing was saved with any of them, and they count all the same.
  for (let i = 0; i < 40; i++) await at(61 * MINUTE);
  for (let i = 0; i < 20; i++) await at(122 * MINUTE);
  await expect(at(122 * MINUTE)).rejects.toMatchObject({
    ...{ message: THIS_DAY, status: 429 },
  });
  await expect(at(23 * HOUR)).rejects.toThrow(THIS_DAY);
  await expect(at(24 * HOUR + MINUTE)).resolves.toBeTruthy();
});

test('photos sent at once are opened one at a time, 10 wait, and a broken one holds up none', async () => {
  const { link } = await linkFor(pharm);
  const shrink = vi.mocked(shrinkPhoto);
  const real = shrink.getMockImplementation()!;
  const gate = Promise.withResolvers<void>();
  let open = 0;
  let mostOpen = 0;
  shrink.mockClear().mockImplementation(async (bytes) => {
    mostOpen = Math.max(mostOpen, ++open);
    await gate.promise;
    try {
      return await real(bytes);
    } finally {
      open--;
    }
  });
  try {
    const refused: unknown[] = [];
    const store = (body: Buffer) =>
      storeUpload(db, link, body).catch((error) => refused.push(error));
    const sent = [store(jpeg.subarray(0, 40))];
    await vi.waitFor(() => expect(shrink).toHaveBeenCalledOnce());
    for (let i = 0; i < 11; i++) sent.push(store(jpeg));
    // The twelfth, while the first is still open.
    await vi.waitFor(() =>
      expect(refused).toMatchObject([
        ...[{ message: 'Too many photos at once. Send them one after the other.' }],
      ])
    );
    expect(refused).toMatchObject([{ status: 429 }]);
    gate.resolve();
    await Promise.all(sent);
    expect(refused.slice(1)).toMatchObject([
      { message: 'The app cannot read this photo. Send it again as a JPEG.' },
    ]);
    expect(await db.$count(photos)).toBe(10);
    expect(mostOpen).toBe(1);
    // There is room again.
    await store(jpeg);
    expect(refused).toHaveLength(2);
  } finally {
    gate.resolve();
    shrink.mockImplementation(real);
  }
});

test('when the room is full a photo is refused', async () => {
  const { token, link } = await linkFor(pharm);
  const { ids } = await keptBill(link);
  const { bytes } = (await rowOf(ids[0]!))!;
  const fill = (used: number) => db.update(photos).set({ bytes: used });

  vi.stubEnv('PHOTO_STORAGE_MB', '1');
  await fill(1_000_000 - bytes + 1);
  const { status, json } = await send(token);
  expect([status, json]).toEqual([507, { error: FULL }]);
  await fill(1_000_000 - bytes);
  expect((await send(token)).status).toBe(200);
  expect((await send(token)).status).toBe(507);
  expect(await photoRoom(db, owner)).toEqual({
    ...{ count: 1, usedBytes: 1_000_000, roomBytes: 1_000_000 },
  });
  await expect(photoRoom(db, pharm)).rejects.toThrow('You are not allowed');

  vi.stubEnv('PHOTO_STORAGE_MB', '0');
  await db.delete(photos);
  expect((await send(token)).status).toBe(507);
  for (const unreadable of ['', 'lots', '-5', '1.5']) {
    vi.stubEnv('PHOTO_STORAGE_MB', unreadable);
    expect((await photoRoom(db, owner)).roomBytes).toBe(400_000_000);
  }
});

test('an upload that nothing was saved with is gone after 60 minutes; one a draft holds lasts as long as the draft', async () => {
  const { link } = await linkFor(pharm);
  const draftId = randomUUID();
  const [loose, held] = [await upload(link), await upload(link)];
  const kept = (await keptBill(link)).ids[0]!;
  // The draft ends before the upload would, and then after it.
  expect(await hold(link, draftId, [held], inMinutes(30))).toEqual([]);
  expect((await rowOf(held))!.expiresAt!.getTime()).toBeGreaterThan(
    inMinutes(58).getTime()
  );
  expect(await hold(link, draftId, [held], inMinutes(85))).toEqual([]);

  await cleanUploads(db, inMinutes(59));
  expect((await rowOf(loose))!.stored).toBeGreaterThan(0);
  await cleanUploads(db, inMinutes(61));
  // Only the count of the day is left of it, and nothing can be saved with that.
  expect(await rowOf(loose)).toMatchObject({ bytes: 0, stored: 0 });
  expect((await rowOf(held))!.stored).toBeGreaterThan(0);
  expect(await hold(link, draftId, [loose, held])).toEqual([loose]);
  await cleanUploads(db, inMinutes(86));
  expect((await rowOf(held))!.stored).toBe(0);
  const keep = keepBillPhotos(db, link.actor, { draftId, ids: [held] });
  expect(await keep).toBe(false);

  await cleanUploads(db, inMinutes(24 * 60 + 1));
  expect([await rowOf(loose), await rowOf(held)]).toEqual([undefined, undefined]);
  expect((await rowOf(kept))!.stored).toBeGreaterThan(0);
});

test("a draft holds only its link's own uploads, and saves only what it holds", async () => {
  const { link } = await linkFor(pharm);
  const { link: other } = await linkFor(pharm);
  const [own, foreign, unknown] = [await upload(link), await upload(other), randomUUID()];
  const kept = (await keptBill(link)).ids[0]!;
  const draftId = randomUUID();
  expect(await hold(link, draftId, [own, foreign, unknown, kept])).toEqual([
    ...[foreign, unknown, kept],
  ]);
  for (const ids of [[foreign], [unknown], [kept], [own, foreign]]) {
    const saving = db.transaction(async (tx) => {
      const isKept = await keepBillPhotos(tx, link.actor, { draftId, ids });
      if (!isKept) throw new Error('not there');
    });
    await expect(saving).rejects.toThrow('not there');
  }
  expect((await rowOf(own))!.kind).toBeNull();
});

test('the database takes no photo that is half kept', async () => {
  const { link } = await linkFor(pharm);
  await upload(link);
  for (const values of [
    { expiresAt: null },
    { expiresAt: null, deliveryId: randomUUID() },
    { kind: 'supplier_bill' as const, expiresAt: null },
    { kind: 'supplier_bill' as const, deliveryId: randomUUID() },
    { kind: 'prescription' as const, expiresAt: null, writtenOn: '2026-12-01' },
  ]) {
    await expect(db.update(photos).set(values)).rejects.toMatchObject({
      cause: { constraint: 'photos_kept_check' },
    });
  }
});

test('a bill photo is opened by the owner and the pharmacy, a prescription by everyone with the patients, and nobody else', async () => {
  const { link } = await linkFor(pharm);
  const patient = await makePatient(db, { createdBy: owner.id });
  const bill = await keptBill(link, 2);
  const older = await keptPrescription(link, patient.id, '2026-11-02');
  const newer = await keptPrescription(link, patient.id, '2026-12-01');
  const loose = await upload(link);

  const everyone = [owner, front, pharm, lab, doctor];
  const opens = (id: string) =>
    Promise.all(
      everyone.map((actor) =>
        readPhoto(db, actor, id).then(
          ({ content }) => content.length > 0,
          (error: Error) => `${error.name}: ${error.message}`
        )
      )
    );
  const no = 'NotFoundError: Photo not found.';
  expect(await opens(bill.ids[0]!)).toEqual([true, no, true, no, no]);
  expect(await opens(newer.id)).toEqual([true, true, true, true, no]);
  for (const id of [loose, randomUUID()]) {
    expect(await opens(id)).toEqual(Array(5).fill(no));
  }

  const facts = {
    ...{ width: 40, height: 30, sentBy: pharm.name, linkLabel: 'Helper' },
  };
  expect(await deliveryPhotos(db, owner, bill.deliveryId)).toMatchObject(
    bill.ids.map((id) => ({
      ...{ id, ...facts, kind: 'supplier_bill', writtenOn: null },
      groupId: bill.deliveryId,
    }))
  );
  const listed = (actor = lab) => patientPrescriptions(db, actor, patient.id);
  const [first, second] = await listed();
  expect(first).toEqual({
    ...{ id: newer.id, ...facts, kind: 'prescription', writtenOn: '2026-12-01' },
    ...{ groupId: newer.draftId, bytes: expect.any(Number) },
    createdAt: expect.any(Date),
  });
  expect(second!.id).toBe(older.id);
  for (const actor of [front, lab, doctor]) {
    await expect(deliveryPhotos(db, actor, bill.deliveryId)).rejects.toThrow(
      'You are not allowed'
    );
  }
  await expect(listed(doctor)).rejects.toThrow('You are not allowed');
});

test('only the owner removes a photo, and the log says so', async () => {
  const { link } = await linkFor(pharm);
  const patient = await makePatient(db, { createdBy: owner.id });
  const bill = await keptBill(link);
  const prescription = await keptPrescription(link, patient.id, '2026-12-01');
  const loose = await upload(link);
  for (const actor of [front, pharm, lab, doctor]) {
    await expect(removePhoto(db, actor, prescription.id)).rejects.toThrow(
      'You are not allowed'
    );
  }
  await removePhoto(db, owner, bill.ids[0]!);
  await removePhoto(db, owner, prescription.id);
  for (const id of [prescription.id, loose, randomUUID()]) {
    await expect(removePhoto(db, owner, id)).rejects.toThrow('Photo not found.');
  }
  expect(await db.$count(photos, isNotNull(photos.kind))).toBe(0);

  const log = await db
    .select()
    .from(auditLog)
    .where(sql`${auditLog.action} like 'photo.%'`)
    .orderBy(auditLog.id);
  const { deliveryId } = bill;
  const of = { entity: 'patient', entityId: patient.id };
  const byLink = { userId: pharm.id, assistantLinkId: link.linkId };
  const byOwner = { userId: owner.id, assistantLinkId: null };
  expect(log).toMatchObject([
    {
      ...{ ...byLink, action: 'photo.add', entity: null, entityId: null },
      detail: { kind: 'supplier_bill', photos: 1, deliveryId },
    },
    {
      ...{ ...byLink, action: 'photo.add', ...of },
      detail: { kind: 'prescription', photos: 1, writtenOn: '2026-12-01' },
    },
    {
      ...{ ...byOwner, action: 'photo.remove', entity: null, entityId: null },
      detail: { kind: 'supplier_bill', deliveryId },
    },
    {
      ...{ ...byOwner, action: 'photo.remove', ...of },
      detail: { kind: 'prescription', deliveryId: null },
    },
  ]);
});

test('turning a link off deletes its uploads that nothing was saved with', async () => {
  const { link } = await linkFor(pharm);
  const { link: other } = await linkFor(pharm);
  const [loose, others] = [await upload(link), await upload(other)];
  const kept = (await keptBill(link)).ids[0]!;
  await revokeAssistantLink(db, owner, link);
  expect(await rowOf(loose)).toBeUndefined();
  expect(await rowOf(others)).toBeDefined();
  expect(await rowOf(kept)).toBeDefined();
  // Of an upload that was let in before.
  await expect(upload(link)).rejects.toThrow('This link was turned off.');
});

// Needs a second connection, for which PGlite would wait for ever.
test.runIf(process.env.TEST_DATABASE_URL)(
  'a photo that is being saved at this moment is not cleaned away',
  async () => {
    const { link } = await linkFor(pharm);
    const draftId = randomUUID();
    const id = await upload(link);
    await hold(link, draftId, [id]);
    await db.transaction(async (tx) => {
      await keepBillPhotos(tx, link.actor, { draftId, ids: [id] });
      await cleanUploads(db, inMinutes(120));
    });
    expect(await rowOf(id)).toMatchObject({ kind: 'supplier_bill' });
    expect((await rowOf(id))!.stored).toBeGreaterThan(0);
  }
);
