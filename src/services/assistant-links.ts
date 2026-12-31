import { randomBytes } from 'node:crypto';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  type SQL,
  sql,
  sum,
} from 'drizzle-orm';
import { type LinkArea, linkAreas, moreAreas } from '@/assistant/areas';
import { type Actor, assertCan, type Role, toActor } from '@/auth/permissions';
import { actorColumns, isActiveDoctor, loadActor } from '@/auth/session';
import type { Db } from '@/db/client';
import {
  assistantDrafts,
  assistantLinks,
  clinicSettings,
  doctors,
  users,
} from '@/db/schema';
import { appUrl } from '@/domain/app-url';
import { assertNotPublicDemo } from '@/domain/demo';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from './audit';
import { hashToken } from './bills/share';
import { dropUploads } from './photos';

/*
 * Private links through which the AI assistant of a member of staff adds to the app and,
 * where the owner allows it, answers questions and changes visits; and the drafts it
 * prepares. The rules are in docs/spec.md, section 2, "Assistant links".
 */

export const LINK_IDLE_DAYS = 30;
export const MAX_WORKING_LINKS = 20;
export const REQUESTS_PER_WINDOW = 120;
export const WINDOW_MINUTES = 10;
export const DRAFT_MINUTES = 30;
export const CHANGES_PER_DRAFT = 100;
export const PATIENTS_PER_DRAFT = 10;
export const DRAFTS_PER_HOUR = 60;
export const SAVED_CHANGES_PER_DAY = 500;
export const PATIENT_CHECKS_PER_DAY = 100;
export const NAMES_PER_DAY = 500;
export const DRAFT_KEEP_HOURS = 24;

const MAX_LABEL = 40;
/** Links that ended longer ago are left out of the list. */
const LISTED_DAYS = 30;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const before = (now: Date, ms: number) => new Date(now.getTime() - ms);

// For the owner

export type LinkState = 'working' | 'off' | 'expired' | 'no_access';
export type AssistantLinkRow = {
  id: number;
  label: string;
  personName: string;
  personRole: Role;
  /** All it can do now. */
  areas: LinkArea[];
  /** Whether it also answers questions and changes visits. */
  isExtended: boolean;
  /** What that comes to for this person, also while it is off. */
  more: LinkArea[];
  createdAt: Date;
  lastUsedAt: Date | null;
  state: LinkState;
};

type LinkTimes = Pick<
  typeof assistantLinks.$inferSelect,
  'createdAt' | 'lastUsedAt' | 'revokedAt'
>;

const idleEnd = ({ createdAt, lastUsedAt }: LinkTimes) =>
  new Date((lastUsedAt ?? createdAt).getTime() + LINK_IDLE_DAYS * DAY);

/** `areas` is empty for a person without access. */
function linkState(link: LinkTimes, areas: LinkArea[], now: Date): LinkState {
  if (link.revokedAt) return 'off';
  if (areas.length === 0) return 'no_access';
  return now > idleEnd(link) ? 'expired' : 'working';
}

function areasOf(person: Actor, { extendedAt }: { extendedAt: Date | null }): LinkArea[] {
  return [...linkAreas(person), ...(extendedAt ? moreAreas(person) : [])];
}

/** Working ones first, then newest; without those off or expired for over 30 days. */
export async function listAssistantLinks(
  db: Db,
  actor: Actor,
  now = new Date()
): Promise<AssistantLinkRow[]> {
  assertCan(actor, 'user.manage');
  const rows = (await loadLinks(db, now)).filter(
    ({ link }) => (link.revokedAt ?? idleEnd(link)) >= before(now, LISTED_DAYS * DAY)
  );
  const isWorking = ({ state }: { state: LinkState }) => state === 'working';
  return [...rows.filter(isWorking), ...rows.filter((row) => !isWorking(row))].map(
    ({ link, person, areas, more, state }) => ({
      id: link.id,
      label: link.label,
      personName: person.fullName,
      personRole: person.role,
      areas,
      isExtended: link.extendedAt !== null,
      more,
      createdAt: link.createdAt,
      lastUsedAt: link.lastUsedAt,
      state,
    })
  );
}

/** Every link ever made, newest first. */
async function loadLinks(db: Db, now: Date) {
  const rows = await db
    .select({
      link: {
        id: assistantLinks.id,
        label: assistantLinks.label,
        createdAt: assistantLinks.createdAt,
        lastUsedAt: assistantLinks.lastUsedAt,
        revokedAt: assistantLinks.revokedAt,
        extendedAt: assistantLinks.extendedAt,
      },
      person: { ...actorColumns, isActive: users.isActive },
    })
    .from(assistantLinks)
    .innerJoin(users, eq(users.id, assistantLinks.userId))
    .leftJoin(doctors, isActiveDoctor)
    .orderBy(desc(assistantLinks.id));
  return rows.map(({ link, person }) => {
    const actor = person.isActive ? toActor(person, person) : null;
    const areas = actor ? areasOf(actor, link) : [];
    const more = actor ? moreAreas(actor) : [];
    return { link, person, areas, more, state: linkState(link, areas, now) };
  });
}

/** Whom a link can be made for: active staff who may add something, by name. */
export async function linkPeople(
  db: Db,
  actor: Actor
): Promise<
  { id: number; fullName: string; role: Role; areas: LinkArea[]; more: LinkArea[] }[]
> {
  assertCan(actor, 'user.manage');
  const people = await db
    .select(actorColumns)
    .from(users)
    .leftJoin(doctors, isActiveDoctor)
    .where(eq(users.isActive, true))
    .orderBy(asc(users.fullName), asc(users.id));
  return people.flatMap((person) => {
    const { id, fullName, role } = person;
    const actor = toActor(person, person);
    const areas = linkAreas(actor);
    return areas.length > 0
      ? [{ id, fullName, role, areas, more: moreAreas(actor) }]
      : [];
  });
}

/** The address holds the token and cannot be had a second time. */
export async function createAssistantLink(
  db: Db,
  actor: Actor,
  input: { userId: number; label: string; isExtended?: boolean }
): Promise<{ id: number; url: string }> {
  assertCan(actor, 'user.manage');
  assertNotPublicDemo();
  const { userId } = input;
  const label = input.label.trim();
  if (!label) throw new ValidationError('Enter a name for the assistant.', 'label');
  if (label.length > MAX_LABEL) {
    throw new ValidationError(`Use at most ${MAX_LABEL} characters.`, 'label');
  }
  const token = randomBytes(32).toString('base64url');
  const id = await db.transaction(async (tx) => {
    // Two made at once would both count 19. `setup.ts` and `stock.ts` have the lock 3.
    await tx.execute(sql`select pg_advisory_xact_lock(4, 0)`);
    const person = await loadActor(tx, userId);
    if (!person || linkAreas(person).length === 0) {
      throw new ValidationError('Choose a person who can add something.', 'userId');
    }
    const links = await loadLinks(tx, new Date());
    if (links.filter(({ state }) => state === 'working').length >= MAX_WORKING_LINKS) {
      throw new ValidationError(
        `There are ${MAX_WORKING_LINKS} working links, the most there can be. Turn one off first.`
      );
    }
    const [link] = await tx
      .insert(assistantLinks)
      .values({
        ...{ tokenHash: hashToken(token), userId, label, createdBy: actor.id },
        ...(input.isExtended ? extendedNow(actor) : {}),
      })
      .returning({ id: assistantLinks.id });
    await logAudit(tx, actor, 'assistant_link.create', 'assistant_link', link!.id, {
      userId,
    });
    if (input.isExtended) {
      await logAudit(tx, actor, 'assistant_link.extend', 'assistant_link', link!.id);
    }
    return link!.id;
  });
  return { id, url: `${appUrl()}/api/assistant/${token}` };
}

const extendedNow = (actor: Actor) => ({
  extendedAt: new Date(),
  extendedBy: actor.id,
});

/** Lets a link answer questions and change visits, or stops it, from the next request on. */
export async function setLinkExtended(
  db: Db,
  actor: Actor,
  { linkId, isExtended }: { linkId: number; isExtended: boolean }
): Promise<void> {
  assertCan(actor, 'user.manage');
  const { id, revokedAt, extendedAt } = assistantLinks;
  await db.transaction(async (tx) => {
    const isOther = isExtended ? isNull(extendedAt) : isNotNull(extendedAt);
    const [changed] = await tx
      .update(assistantLinks)
      .set(isExtended ? extendedNow(actor) : { extendedAt: null, extendedBy: null })
      .where(and(eq(id, linkId), isNull(revokedAt), isOther))
      .returning({ id });
    if (changed) {
      const action = isExtended ? 'assistant_link.extend' : 'assistant_link.restrict';
      return logAudit(tx, actor, action, 'assistant_link', linkId);
    }
    const [link] = await tx
      .select({ revokedAt })
      .from(assistantLinks)
      .where(eq(id, linkId));
    if (!link) throw new NotFoundError('Link not found.');
    if (link.revokedAt) throw new ConflictError('This link is turned off.');
  });
}

/** For good, from the next request on. Nothing changes for a link that is off already. */
export async function revokeAssistantLink(
  db: Db,
  actor: Actor,
  { linkId }: { linkId: number }
): Promise<void> {
  assertCan(actor, 'user.manage');
  await db.transaction(async (tx) => {
    const isLink = eq(assistantLinks.id, linkId);
    const [revoked] = await tx
      .update(assistantLinks)
      .set({ revokedAt: new Date(), revokedBy: actor.id })
      .where(and(isLink, isNull(assistantLinks.revokedAt)))
      .returning({ id: assistantLinks.id });
    if (revoked) {
      // `keepDraft` waits for the row above and then keeps nothing more.
      await tx.update(assistantDrafts).set({ content: null }).where(isUnsavedOf(linkId));
      await dropUploads(tx, linkId);
      await logAudit(tx, actor, 'assistant_link.revoke', 'assistant_link', linkId);
    } else if ((await tx.$count(assistantLinks, isLink)) === 0) {
      throw new NotFoundError('Link not found.');
    }
  });
}

// For the endpoint

export type OpenedLink = {
  linkId: number;
  label: string;
  /** The person, with the rights of this moment, and the link for the log. */
  actor: Actor;
  areas: LinkArea[];
  clinicName: string;
};

/** No login here, so the token is the only key. Counts as a use of the link. */
export async function openLink(
  db: Db,
  token: string,
  now = new Date()
): Promise<{ link: OpenedLink } | 'expired' | 'limited' | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [found] = await db
    .select({
      id: assistantLinks.id,
      label: assistantLinks.label,
      userId: assistantLinks.userId,
      createdAt: assistantLinks.createdAt,
      lastUsedAt: assistantLinks.lastUsedAt,
      revokedAt: assistantLinks.revokedAt,
      extendedAt: assistantLinks.extendedAt,
      clinicName: clinicSettings.clinicName,
    })
    .from(assistantLinks)
    .crossJoin(clinicSettings)
    .where(eq(assistantLinks.tokenHash, hashToken(token)));
  if (!found) return null;
  const person = await loadActor(db, found.userId);
  if (!person) return null;
  const areas = areasOf(person, found);
  const state = linkState(found, areas, now);
  if (state === 'expired') return 'expired';
  if (state !== 'working') return null;

  const { windowStart, windowCount } = assistantLinks;
  const isNewWindow = or(
    isNull(windowStart),
    lt(windowStart, before(now, WINDOW_MINUTES * MINUTE))
  );
  const [used] = await db
    .update(assistantLinks)
    .set({
      lastUsedAt: now,
      windowStart: sql`case when ${isNewWindow} then ${sql.param(now, windowStart)} else ${windowStart} end`,
      windowCount: sql`case when ${isNewWindow} then 1 else ${windowCount} + 1 end`,
    })
    // It may have been turned off since it was read above.
    .where(and(eq(assistantLinks.id, found.id), isNull(assistantLinks.revokedAt)))
    .returning({ windowCount });
  if (!used) return null;
  if (used.windowCount > REQUESTS_PER_WINDOW) return 'limited';
  const { id: linkId, label, clinicName } = found;
  const actor = { ...person, assistantLinkId: linkId };
  return { link: { linkId, label, actor, areas, clinicName } };
}

/**
 * Counts the patients in an answer before it is given, or refuses it. Each counts every
 * time it is shown, and a search that finds nobody counts as one. The first of each 24
 * hours is in the log.
 */
export async function countNames(
  db: Db,
  { linkId, actor }: OpenedLink,
  count: number,
  now = new Date()
): Promise<void> {
  if (count === 0) return;
  const { id, namesStart, namesCount } = assistantLinks;
  const isNewWindow = sql`(${isNull(namesStart)} or ${lt(namesStart, before(now, DAY))})`;
  const total = sql<number>`case when ${isNewWindow} then ${count}::int else coalesce(${namesCount}, 0) + ${count}::int end`;
  await db.transaction(async (tx) => {
    const [counted] = await tx
      .update(assistantLinks)
      .set({
        namesStart: sql`case when ${isNewWindow} then ${sql.param(now, namesStart)} else ${namesStart} end`,
        namesCount: total,
      })
      .where(and(eq(id, linkId), lte(total, NAMES_PER_DAY)))
      .returning({ namesStart, namesCount });
    if (!counted) {
      throw new ValidationError(
        `This link has shown ${NAMES_PER_DAY} names of patients in 24 hours, the most it may. Look in the app.`
      );
    }
    const isFirst =
      counted.namesCount === count && counted.namesStart?.getTime() === now.getTime();
    if (!isFirst) return;
    await logAudit(tx, actor, 'assistant_link.names', 'assistant_link', linkId);
  });
}

/*
 * The locks of a link, in the order in which they are taken:
 * 1. `holdLink`, first in the transaction of every `prepare` and `save`. Nobody waits for
 *    it, so it cannot be part of a deadlock.
 * 2. `lockNewPatients`, before `save` touches a row of the clinic. Who waits here holds
 *    nothing but the own link and draft, which nobody with this lock asks for.
 * 3. The rows that the services lock, as for staff.
 * 4. `lockLink`, before the photos and drafts of the link: `revokeAssistantLink` takes
 *    them in this order too.
 */

/**
 * One `prepare` or `save` of a link at a time: without this, one link could keep all
 * connections to the database busy. Requests sent side by side also count each other.
 */
export async function holdLink(tx: Db, { linkId }: OpenedLink): Promise<void> {
  const [lock] = await tx
    .select({ isHeld: sql<boolean>`pg_try_advisory_xact_lock(4, ${linkId}::int)` })
    .from(clinicSettings);
  if (!lock!.isHeld) {
    throw new ValidationError(
      'This link is still busy with another request. Wait a moment and try again.'
    );
  }
}

/** So that of two links that register the same person, the second sees the first. */
export async function lockNewPatients(tx: Db): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(5, 0)`);
}

/**
 * Keeps the link from being turned off until the transaction ends. Nobody would clean up
 * what is stored for it after `revokeAssistantLink` has.
 */
export async function lockLink(tx: Db, { linkId }: OpenedLink): Promise<void> {
  const [working] = await tx
    .select({ id: assistantLinks.id })
    .from(assistantLinks)
    .where(and(eq(assistantLinks.id, linkId), isNull(assistantLinks.revokedAt)))
    .for('share');
  if (!working) throw new ValidationError('This link was turned off.');
}

const isUnsavedOf = (linkId: number) =>
  and(
    eq(assistantDrafts.linkId, linkId),
    isNull(assistantDrafts.savedAt),
    isNotNull(assistantDrafts.content)
  );

/**
 * Empties the drafts of all links that expired without being saved, and deletes the old
 * ones. Outside the transaction of `prepare`, so that it holds for a refused one too.
 */
export async function cleanDrafts(db: Db, now = new Date()): Promise<void> {
  const { id, content, createdAt, expiresAt, savedAt } = assistantDrafts;
  // One that is being saved at this moment is left for the next time, not waited for.
  const idle = (where: SQL | undefined) =>
    inArray(
      id,
      db
        .select({ id })
        .from(assistantDrafts)
        .where(where)
        .for('update', { skipLocked: true })
    );
  await db
    .update(assistantDrafts)
    .set({ content: null })
    .where(idle(and(isNull(savedAt), lte(expiresAt, now), isNotNull(content))));
  await db
    .delete(assistantDrafts)
    .where(idle(lt(createdAt, before(now, DRAFT_KEEP_HOURS * HOUR))));
}

/** When a draft made at `now` can no longer be saved. */
export const draftEnd = (now: Date) => new Date(now.getTime() + DRAFT_MINUTES * MINUTE);

/**
 * Stores what `prepare` has checked, unless the link has used up one of its limits, and
 * ends the draft before it. In a transaction that began with `holdLink`.
 */
export async function keepDraft(
  tx: Db,
  link: OpenedLink,
  draft: {
    id: string;
    content: object;
    items: number;
    /** New ones and those looked up by their number. */
    patients: number;
    lookAlikes: string[];
  },
  now = new Date()
): Promise<void> {
  const { linkId } = link;
  const { createdAt, savedAt } = assistantDrafts;
  await lockLink(tx, link);
  const [used] = await tx
    .select({
      lastHour: sql`count(*) filter (where ${gt(createdAt, before(now, HOUR))})`.mapWith(
        Number
      ),
      patients: sql`coalesce(${sum(assistantDrafts.patients)}, 0)`.mapWith(Number),
      saved:
        sql`coalesce(${sum(assistantDrafts.items)} filter (where ${isNotNull(savedAt)}), 0)`.mapWith(
          Number
        ),
    })
    .from(assistantDrafts)
    .where(
      and(
        eq(assistantDrafts.linkId, linkId),
        gt(createdAt, before(now, DRAFT_KEEP_HOURS * HOUR))
      )
    );
  if (used!.lastHour >= DRAFTS_PER_HOUR) {
    throw new ValidationError(
      'Too many drafts in the last hour. Wait a little and try again.'
    );
  }
  if (used!.patients + draft.patients > PATIENT_CHECKS_PER_DAY) {
    throw new ValidationError(
      `This link has checked ${PATIENT_CHECKS_PER_DAY} patients in 24 hours, the most it may. Do the others in the app.`
    );
  }
  if (used!.saved + draft.items > SAVED_CHANGES_PER_DAY) {
    throw new ValidationError(
      `This link has saved ${SAVED_CHANGES_PER_DAY} changes in 24 hours, the most it may.`
    );
  }
  await tx
    .update(assistantDrafts)
    .set({ expiresAt: now, content: null })
    .where(isUnsavedOf(linkId));
  await tx.insert(assistantDrafts).values({
    ...draft,
    linkId,
    createdAt: now,
    expiresAt: draftEnd(now),
  });
}

/**
 * Claims a draft for saving, first in the transaction that saves it: when that fails, the
 * draft can be saved again. `saved` is what `finishDraft` stored the first time. The limit
 * of saved changes needs no second look: `keepDraft` counted this draft, and ended all
 * others that could have been saved since.
 */
export async function takeDraft(
  tx: Db,
  link: OpenedLink,
  draftId: string,
  now = new Date()
): Promise<
  { content: object; lookAlikes: string[] } | { saved: object } | 'expired' | null
> {
  const { content, lookAlikes, result, expiresAt, savedAt } = assistantDrafts;
  const isDraft = and(
    eq(assistantDrafts.id, draftId),
    eq(assistantDrafts.linkId, link.linkId)
  );
  await holdLink(tx, link);
  const [taken] = await tx
    .update(assistantDrafts)
    .set({ savedAt: now })
    // A replaced one is empty: the clock of another server may still think it is in time.
    .where(and(isDraft, isNull(savedAt), gt(expiresAt, now), isNotNull(content)))
    .returning({ content, lookAlikes });
  if (!taken) {
    const [draft] = await tx
      .select({ result, savedAt })
      .from(assistantDrafts)
      .where(isDraft);
    if (!draft) return null;
    return draft.savedAt ? { saved: draft.result! } : 'expired';
  }
  return { content: taken.content!, lookAlikes: taken.lookAlikes };
}

/** `result` holds ids and numbers, no names of patients. */
export async function finishDraft(
  tx: Db,
  draftId: string,
  result: object
): Promise<void> {
  await tx
    .update(assistantDrafts)
    .set({ result, content: null })
    .where(eq(assistantDrafts.id, draftId));
}
