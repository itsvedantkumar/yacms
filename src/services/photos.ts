import { randomUUID } from 'node:crypto';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  type SQL,
  sql,
  sum,
} from 'drizzle-orm';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { assistantLinks, type photoKind, photos, users } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { assertNotPublicDemo } from '@/domain/demo';
import { NotFoundError, ValidationError } from '@/domain/errors';
import { shrinkPhoto, type SmallPhoto, sniffPhoto } from '@/domain/photo-image';
import { photoRoomBytes } from '@/domain/photo-room';
import type { OpenedLink } from './assistant-links';
import { logAudit } from './audit';
import { getPatient, isCalendarDay } from './patients';

/*
 * Photos the app keeps. Through an assistant link comes first an upload that belongs to
 * nothing, then, once a draft that names it is saved, a supplier's bill or a prescription.
 * A prescription also comes from the patient's page, kept at once. The rules are in
 * docs/spec.md, section 2, "Assistant links". Only `readPhoto` selects `content`.
 */

export const PHOTO_UPLOAD_BYTES = 4_000_000;
export const PHOTO_PENDING_MINUTES = 60;
export const PHOTOS_WAITING = 10;
export const PHOTOS_PER_HOUR = 40;
export const PHOTOS_PER_DAY = 100;
export const OWN_PHOTOS_PER_HOUR = 100;
export const OWN_PHOTOS_PER_DAY = 300;
export const BILL_PHOTOS_PER_DELIVERY = 8;
export const PRESCRIPTIONS_PER_DRAFT = 10;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type PhotoKind = (typeof photoKind.enumValues)[number];
export type PhotoFacts = {
  id: string;
  kind: PhotoKind;
  bytes: number;
  width: number;
  height: number;
  createdAt: Date;
  sentBy: string;
  linkLabel: string | null;
  writtenOn: string | null;
  /** The pages of one prescription share it. */
  groupId: string | null;
};

/** An upload the app does not take, with the status of the answer. */
export class UploadRefused extends ValidationError {
  constructor(
    message: string,
    readonly status: 415 | 429 | 507
  ) {
    super(message);
  }
}

// Uploads

/** Keeps a photo for an hour, so that a draft can name it. */
export async function storeUpload(
  db: Db,
  link: OpenedLink,
  body: Buffer,
  now = new Date()
): Promise<{ id: string }> {
  if (!sniffPhoto(body)) {
    throw new UploadRefused(
      'Send a photo as JPEG, PNG or WebP. Turn a PDF page or a HEIC photo into a JPEG first.',
      415
    );
  }
  await cleanUploads(db, now);
  // Before the work of opening it, and again with its size when no other can come between.
  await assertRoom(db, fromLink(link), 1, 0, now);
  const photo = await inTurn(() => shrinkPhoto(body));
  const bytes = photo.content.length;
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await lockRoom(tx);
    // Nobody would delete an upload that comes after `revokeAssistantLink` has.
    const [working] = await tx
      .select({ id: assistantLinks.id })
      .from(assistantLinks)
      .where(and(eq(assistantLinks.id, link.linkId), isNull(assistantLinks.revokedAt)))
      .for('share');
    if (!working) throw new ValidationError('This link was turned off.');
    await assertRoom(tx, fromLink(link), 1, bytes, now);
    await tx.insert(photos).values({
      ...photo,
      id,
      bytes,
      linkId: link.linkId,
      createdBy: link.actor.id,
      createdAt: now,
      expiresAt: new Date(now.getTime() + PHOTO_PENDING_MINUTES * MINUTE),
    });
  });
  return { id };
}

/** The photo being opened in this process and those that wait. */
let inLine = 0;
let lastInLine: Promise<void> = Promise.resolve();

/**
 * One photo is opened at a time: a small file can take hundreds of megabytes, and all
 * uploads share the memory of the process.
 */
async function inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
  if (inLine > PHOTOS_WAITING) {
    throw new UploadRefused(
      'Too many photos at once. Send them one after the other.',
      429
    );
  }
  inLine++;
  const result = lastInLine.then(work);
  // Also after a photo that could not be read.
  const leave = () => {
    inLine--;
  };
  lastInLine = result.then(leave, leave);
  return result;
}

/** Two at once would each count without the other. Held for a few statements only. */
const lockRoom = (tx: Db) => tx.execute(sql`select pg_advisory_xact_lock(6, 0)`);

/** Whose photos count together, how many they may be, and what is said when it is too many. */
type Sender = {
  sent: SQL;
  perHour: number;
  perDay: number;
  dayWords: string;
  fullWords: string;
};

const fromLink = ({ linkId }: OpenedLink): Sender => ({
  sent: eq(photos.linkId, linkId),
  perHour: PHOTOS_PER_HOUR,
  perDay: PHOTOS_PER_DAY,
  dayWords: `This link has sent ${PHOTOS_PER_DAY} photos in 24 hours, the most it may.`,
  fullWords:
    'The room for photos in the clinic app is full. This photo was not kept. Save the changes without it and tell the owner.',
});

const fromPerson = (actor: Actor): Sender => ({
  sent: and(isNull(photos.linkId), eq(photos.createdBy, actor.id))!,
  perHour: OWN_PHOTOS_PER_HOUR,
  perDay: OWN_PHOTOS_PER_DAY,
  dayWords: `This login has added ${OWN_PHOTOS_PER_DAY} photos in 24 hours, the most it may.`,
  fullWords:
    'There is no space left for photos. Nothing was saved. The owner can remove old ones.',
});

async function assertRoom(
  db: Db,
  { sent, perHour, perDay, dayWords, fullWords }: Sender,
  count: number,
  newBytes: number,
  now: Date
): Promise<void> {
  const since = (ms: number) =>
    sql`count(*) filter (where ${and(
      sent,
      gt(photos.createdAt, new Date(now.getTime() - ms))
    )})`.mapWith(Number);
  const [used] = await db
    .select({ lastHour: since(HOUR), lastDay: since(DAY), bytes: usedBytes })
    .from(photos);
  if (used!.lastHour + count > perHour) {
    throw new UploadRefused(
      'Too many photos in the last hour. Wait a little and try again.',
      429
    );
  }
  if (used!.lastDay + count > perDay) throw new UploadRefused(dayWords, 429);
  const room = photoRoomBytes();
  if (used!.bytes >= room || used!.bytes + newBytes > room) {
    throw new UploadRefused(fullWords, 507);
  }
}

const usedBytes = sql`coalesce(${sum(photos.bytes)}, 0)`.mapWith(Number);

/** Not kept, and not emptied by `cleanUploads` either. */
const isUpload = and(isNull(photos.kind), gt(photos.bytes, 0));

/**
 * Ties uploads to a draft for as long as it can be saved. Returns the ids that are not
 * there: unknown, expired, kept already or of another link, without saying which.
 */
export async function holdPhotos(
  tx: Db,
  link: OpenedLink,
  draftId: string,
  ids: string[],
  until: Date,
  now = new Date()
): Promise<string[]> {
  const { expiresAt } = photos;
  const held = await tx
    .update(photos)
    .set({
      draftId,
      expiresAt: sql`greatest(${expiresAt}, ${sql.param(until, expiresAt)})`,
    })
    .where(
      and(
        inArray(photos.id, ids),
        eq(photos.linkId, link.linkId),
        isUpload,
        gt(expiresAt, now)
      )
    )
    .returning({ id: photos.id });
  const found = new Set(held.map(({ id }) => id));
  return ids.filter((id) => !found.has(id));
}

/**
 * Keeps what the draft holds as photos of the bill of its delivery. `false` when one is no
 * longer there: the caller then has to roll back, because the others are kept already.
 */
export async function keepBillPhotos(
  tx: Db,
  actor: Actor,
  { draftId, ids }: { draftId: string; ids: string[] }
): Promise<boolean> {
  const kind = 'supplier_bill';
  // The draft's id is also the request id of its delivery.
  const isKept = await keep(tx, draftId, ids, { kind, deliveryId: draftId });
  if (isKept) {
    const detail = { kind, photos: ids.length, deliveryId: draftId };
    await logAudit(tx, actor, 'photo.add', undefined, undefined, detail);
  }
  return isKept;
}

/** The same for the pages of one prescription, on the file of a patient. */
export async function keepPrescription(
  tx: Db,
  actor: Actor,
  input: { draftId: string; patientId: number; writtenOn: string; ids: string[] }
): Promise<boolean> {
  const { draftId, patientId, writtenOn, ids } = input;
  const kind = 'prescription';
  const isKept = await keep(tx, draftId, ids, { kind, patientId, writtenOn });
  if (isKept) {
    const detail = { kind, photos: ids.length, writtenOn };
    await logAudit(tx, actor, 'photo.add', 'patient', patientId, detail);
  }
  return isKept;
}

async function keep(
  tx: Db,
  draftId: string,
  ids: string[],
  values: Partial<typeof photos.$inferInsert>
): Promise<boolean> {
  const kept = await tx
    .update(photos)
    .set({
      ...values,
      expiresAt: null,
      page: sql`array_position(${sql.param(ids)}::uuid[], ${photos.id})`,
    })
    .where(and(inArray(photos.id, ids), eq(photos.draftId, draftId), isUpload))
    .returning({ id: photos.id });
  return kept.length === ids.length;
}

/**
 * Empties the uploads of all links that expired with nothing saved, and deletes them when
 * they are a day old: until then they count as sent.
 */
export async function cleanUploads(db: Db, now = new Date()): Promise<void> {
  const isExpired = and(isNull(photos.kind), lte(photos.expiresAt, now));
  // One that is being saved at this moment is left for the next time, not waited for.
  const idle = (where: SQL | undefined) =>
    inArray(
      photos.id,
      db
        .select({ id: photos.id })
        .from(photos)
        .where(where)
        .for('update', { skipLocked: true })
    );
  await db
    .update(photos)
    .set({ content: Buffer.alloc(0), bytes: 0 })
    .where(idle(and(isExpired, isUpload)));
  await db
    .delete(photos)
    .where(idle(and(isExpired, lte(photos.createdAt, new Date(now.getTime() - DAY)))));
}

/** Of a link that is turned off. */
export async function dropUploads(tx: Db, linkId: number): Promise<void> {
  await tx.delete(photos).where(and(eq(photos.linkId, linkId), isNull(photos.kind)));
}

// Added on the patient's page

/** What can stand as the date on a prescription. */
export const isPrescriptionDay = (day: string): boolean =>
  isCalendarDay(day) && day >= '2000-01-01' && day <= istDate();

/** All pages at once or none. The same `requestId` again changes nothing. */
export async function addPrescription(
  db: Db,
  actor: Actor,
  input: { requestId: string; patientId: number; writtenOn: string; pages: Buffer[] },
  now = new Date()
): Promise<void> {
  assertNotPublicDemo();
  const { requestId: draftId, patientId, writtenOn, pages } = input;
  await getPatient(db, actor, patientId);
  if (!isPrescriptionDay(writtenOn)) {
    throw new ValidationError('Choose a day up to today.', 'writtenOn');
  }
  if (!pages.every(sniffPhoto)) {
    throw new ValidationError(
      'This file cannot be opened as a photo. Choose a JPEG or PNG.'
    );
  }
  const isKept = async (db: Db) =>
    (await db.$count(
      photos,
      and(eq(photos.draftId, draftId), eq(photos.patientId, patientId))
    )) > 0;
  if (await isKept(db)) return;
  await cleanUploads(db, now);
  const sender = fromPerson(actor);
  // Before the work of opening them, and again with their size, as in `storeUpload`.
  await assertRoom(db, sender, pages.length, 0, now);
  const small: SmallPhoto[] = [];
  for (const page of pages) small.push(await inTurn(() => shrinkPhoto(page)));
  const newBytes = small.reduce((total, { content }) => total + content.length, 0);

  const kind = 'prescription';
  await db.transaction(async (tx) => {
    await lockRoom(tx);
    if (await isKept(tx)) return;
    await assertRoom(tx, sender, pages.length, newBytes, now);
    await tx.insert(photos).values(
      small.map((photo, i) => ({
        ...photo,
        ...({ id: randomUUID(), kind, patientId, writtenOn, draftId } as const),
        bytes: photo.content.length,
        page: i + 1,
        createdBy: actor.id,
        createdAt: now,
      }))
    );
    const detail = { kind, photos: pages.length, writtenOn };
    await logAudit(tx, actor, 'photo.add', 'patient', patientId, detail);
  });
}

// Kept photos

/** Pages, not prescriptions. */
export async function countPrescriptionPhotos(
  db: Db,
  actor: Actor,
  patientId: number
): Promise<number> {
  assertCan(actor, 'patient.read');
  return db.$count(
    photos,
    and(eq(photos.kind, 'prescription'), eq(photos.patientId, patientId))
  );
}

/** In the order of the pages. */
export async function deliveryPhotos(
  db: Db,
  actor: Actor,
  deliveryId: string
): Promise<PhotoFacts[]> {
  assertCan(actor, 'stock.manage');
  return selectFacts(db, 'supplier_bill', eq(photos.deliveryId, deliveryId)).orderBy(
    asc(photos.page),
    asc(photos.createdAt),
    asc(photos.id)
  );
}

/**
 * All of them, the newest date first and of one date what came last, with the pages of one
 * prescription together in their order.
 */
export async function patientPrescriptions(
  db: Db,
  actor: Actor,
  patientId: number
): Promise<PhotoFacts[]> {
  assertCan(actor, 'patient.read');
  return selectFacts(db, 'prescription', eq(photos.patientId, patientId)).orderBy(
    desc(photos.writtenOn),
    sql`max(${photos.createdAt}) over (partition by ${photos.writtenOn}, ${photos.draftId}) desc`,
    asc(photos.draftId),
    asc(photos.page),
    asc(photos.createdAt),
    asc(photos.id)
  );
}

const selectFacts = (db: Db, kind: PhotoKind, where: SQL) =>
  db
    .select({
      id: photos.id,
      kind: sql<PhotoKind>`${photos.kind}`,
      bytes: photos.bytes,
      width: photos.width,
      height: photos.height,
      createdAt: photos.createdAt,
      sentBy: users.fullName,
      linkLabel: assistantLinks.label,
      writtenOn: photos.writtenOn,
      groupId: photos.draftId,
    })
    .from(photos)
    .innerJoin(users, eq(users.id, photos.createdBy))
    .leftJoin(assistantLinks, eq(assistantLinks.id, photos.linkId))
    .where(and(eq(photos.kind, kind), where));

/** A photo this person may not see is answered like one that is not there. */
export async function readPhoto(
  db: Db,
  actor: Actor,
  id: string
): Promise<{ content: Buffer }> {
  const kinds: PhotoKind[] = [];
  if (can(actor, 'stock.manage')) kinds.push('supplier_bill');
  if (can(actor, 'patient.read')) kinds.push('prescription');
  const [photo] = await db
    .select({ content: photos.content })
    .from(photos)
    .where(and(eq(photos.id, id), inArray(photos.kind, kinds)));
  if (!photo) throw new NotFoundError('Photo not found.');
  return photo;
}

/** For good. */
export async function removePhoto(db: Db, actor: Actor, id: string): Promise<void> {
  assertCan(actor, 'photo.remove');
  await db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(photos)
      .where(and(eq(photos.id, id), isNotNull(photos.kind)))
      .returning({
        kind: photos.kind,
        deliveryId: photos.deliveryId,
        patientId: photos.patientId,
      });
    if (!removed) throw new NotFoundError('Photo not found.');
    const { kind, deliveryId, patientId } = removed;
    const entity = patientId === null ? undefined : 'patient';
    const detail = { kind, deliveryId };
    await logAudit(tx, actor, 'photo.remove', entity, patientId ?? undefined, detail);
  });
}

/** `count` is of the kept ones; `usedBytes` is what the limit looks at, uploads included. */
export async function photoRoom(
  db: Db,
  actor: Actor
): Promise<{ count: number; usedBytes: number; roomBytes: number }> {
  assertCan(actor, 'user.manage');
  const [used] = await db
    .select({ count: sql`count(${photos.kind})`.mapWith(Number), usedBytes })
    .from(photos);
  return { ...used!, roomBytes: photoRoomBytes() };
}
