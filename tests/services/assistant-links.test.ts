import { createHash, randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import { auditHref, auditSentence } from '@/app/(app)/reports/audit/sentence';
import { linkAreas, moreAreas } from '@/assistant/areas';
import type { Actor } from '@/auth/permissions';
import * as session from '@/auth/session';
import type { Db } from '@/db/client';
import { assistantDrafts, assistantLinks, auditLog, users } from '@/db/schema';
import { ConflictError, ForbiddenError, NotFoundError } from '@/domain/errors';
import {
  cleanDrafts,
  countNames,
  createAssistantLink,
  finishDraft,
  holdLink,
  keepDraft,
  linkPeople,
  listAssistantLinks,
  type OpenedLink,
  openLink,
  revokeAssistantLink,
  setLinkExtended,
  takeDraft,
} from '@/services/assistant-links';
import { createPatient } from '@/services/patients';
import { auditTrail } from '@/services/reports';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor, makeUser } from '../helpers/fixtures';

vi.mock('@/auth/session', async (original) => {
  const real = await original<typeof session>();
  return { ...real, loadActor: vi.fn(real.loadActor) };
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let pharm: Actor;
let lab: Actor;
let doctor: Actor;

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
  await db.execute(sql`truncate assistant_links cascade`);
});
afterEach(() => void vi.unstubAllEnvs());
afterAll(() => testDb.close());

const later = (ms: number) => new Date(Date.now() + ms);
const make = (person: Actor, label = 'Helper') =>
  createAssistantLink(db, owner, { userId: person.id, label });
const tokenOf = ({ url }: { url: string }) => url.split('/').at(-1)!;
const rowOf = async (id: number) =>
  (await db.select().from(assistantLinks).where(eq(assistantLinks.id, id)))[0]!;
/** A row as it would be after a while, without going through the service. */
async function insertLink(values: Partial<typeof assistantLinks.$inferInsert> = {}) {
  const [row] = await db
    .insert(assistantLinks)
    .values({
      ...{ tokenHash: randomUUID(), userId: pharm.id, label: 'Old', createdBy: owner.id },
      ...values,
    })
    .returning();
  return row!;
}
async function opened(person: Actor): Promise<OpenedLink> {
  const result = await openLink(db, tokenOf(await make(person)));
  if (result === null || typeof result === 'string') throw new Error(`Got ${result}`);
  return result.link;
}

test('each role may add to the areas of its permissions, a doctor to none', () => {
  expect([owner, front, pharm, lab, doctor].map(linkAreas)).toEqual([
    ['stock', 'doctors', 'prices', 'patients', 'prescriptions'],
    ['patients', 'prescriptions'],
    ['stock', 'patients', 'prescriptions'],
    ['patients', 'prescriptions'],
    [],
  ]);
});

/** What the switch gives the front desk. */
const OF_DESK = [
  ...['day', 'visits', 'days_off', 'patient_details', 'find_patients', 'dues'],
];

test('the switch gives each role what its permissions allow, a doctor nothing', () => {
  expect([owner, front, pharm, lab, doctor].map((actor) => moreAreas(actor))).toEqual([
    [...OF_DESK, 'stock_counts'],
    OF_DESK,
    ['day', 'find_patients', 'stock_counts'],
    ['day', 'find_patients'],
    [],
  ]);
  vi.stubEnv('REQUESTS_GITHUB_REPO', 'someone/clinic');
  expect(moreAreas(lab)).not.toContain('requests');
  vi.stubEnv('REQUESTS_GITHUB_TOKEN', 'key');
  expect(moreAreas(lab)).toContain('requests');
  expect(moreAreas(doctor)).toEqual([]);
  vi.stubEnv('REQUESTS_GITHUB_REPO', 'someone/clinic/issues?x=');
  expect(moreAreas(lab)).not.toContain('requests');
  vi.stubEnv('REQUESTS_GITHUB_REPO', 'someone/clinic');
  vi.stubEnv('DEMO_PUBLIC', '1');
  expect(moreAreas(lab)).not.toContain('requests');
});

describe('making, listing and turning off links', () => {
  test('only the owner makes, lists and turns off links', async () => {
    const { id } = await make(pharm);
    for (const actor of [front, pharm, lab, doctor]) {
      const calls = [
        () => createAssistantLink(db, actor, { userId: pharm.id, label: 'Mine' }),
        () => listAssistantLinks(db, actor),
        () => linkPeople(db, actor),
        () => revokeAssistantLink(db, actor, { linkId: id }),
        () => setLinkExtended(db, actor, { linkId: id, isExtended: true }),
      ];
      for (const call of calls) await expect(call()).rejects.toThrow(ForbiddenError);
    }
    expect(await listAssistantLinks(db, owner)).toMatchObject([{ id, state: 'working' }]);
  });

  test('no link can be made in the public demo', async () => {
    vi.stubEnv('DEMO_PUBLIC', '1');
    await expect(make(pharm)).rejects.toThrow('This is switched off in the public demo.');
    expect(await db.$count(assistantLinks)).toBe(0);
  });

  test('the database holds the hash of the token and nowhere the token', async () => {
    vi.stubEnv('APP_URL', 'https://clinic.example');
    const link = await make(pharm, '  Instinct ');
    expect(link.url).toMatch(
      /^https:\/\/clinic\.example\/api\/assistant\/[A-Za-z0-9_-]{43}$/
    );
    const token = tokenOf(link);
    const row = await rowOf(link.id);
    expect(row).toMatchObject({
      tokenHash: createHash('sha256').update(token).digest('hex'),
      ...{ userId: pharm.id, label: 'Instinct', createdBy: owner.id },
    });
    const log = await db.select().from(auditLog);
    expect(JSON.stringify([row, log])).not.toContain(token);
    expect(tokenOf(await make(pharm))).not.toBe(token);
  });

  test('a link needs a name of at most 40 characters', async () => {
    await expect(make(pharm, '  ')).rejects.toMatchObject({
      ...{ name: 'ValidationError', field: 'label' },
      message: 'Enter a name for the assistant.',
    });
    await expect(make(pharm, 'x'.repeat(41))).rejects.toMatchObject({
      ...{ name: 'ValidationError', field: 'label' },
      message: 'Use at most 40 characters.',
    });
    await expect(make(pharm, ` ${'x'.repeat(40)} `)).resolves.toBeTruthy();
  });

  test('a person who may add nothing, has no access or does not exist gets no link', async () => {
    const gone = await makeUser(db, { role: 'pharmacy', isActive: false });
    for (const userId of [doctor.id, gone.id, 999_999]) {
      await expect(
        createAssistantLink(db, owner, { userId, label: 'Helper' })
      ).rejects.toMatchObject({
        ...{ name: 'ValidationError', field: 'userId' },
        message: 'Choose a person who can add something.',
      });
    }
    expect(await db.$count(assistantLinks)).toBe(0);
  });

  test('links can be made for active staff who may add something, by name', async () => {
    const zoya = await makeUser(db, { role: 'lab', fullName: 'Zoya Test' });
    const amit = await makeUser(db, { role: 'pharmacy', fullName: 'Amit Test' });
    await makeUser(db, { role: 'lab', fullName: 'Bela Test', isActive: false });
    await makeUser(db, { role: 'doctor', fullName: 'Chitra Test' });
    const people = await linkPeople(db, owner);
    expect(people.filter(({ fullName }) => fullName.endsWith(' Test'))).toEqual([
      {
        ...{ id: amit.id, fullName: 'Amit Test', role: 'pharmacy' },
        areas: ['stock', 'patients', 'prescriptions'],
        more: ['day', 'find_patients', 'stock_counts'],
      },
      {
        ...{ id: zoya.id, fullName: 'Zoya Test', role: 'lab' },
        areas: ['patients', 'prescriptions'],
        more: ['day', 'find_patients'],
      },
    ]);
  });

  test('the 21st working link is refused; those that do not work leave room', async () => {
    const gone = await makeUser(db, { role: 'pharmacy', isActive: false });
    await insertLink({ revokedAt: new Date() });
    await insertLink({ createdAt: later(-31 * DAY) });
    await insertLink({ userId: gone.id });
    for (let i = 0; i < 19; i++) await insertLink();
    const { id } = await make(pharm);
    await expect(make(pharm)).rejects.toThrow(
      'There are 20 working links, the most there can be. Turn one off first.'
    );
    await revokeAssistantLink(db, owner, { linkId: id });
    await expect(make(pharm)).resolves.toBeTruthy();
  });

  // Several connections at once: shows a race only with TEST_DATABASE_URL.
  test('links made at the same time count each other', async () => {
    for (let i = 0; i < 18; i++) await insertLink();
    const made = await Promise.allSettled(Array.from({ length: 5 }, () => make(pharm)));
    expect(made.filter(({ status }) => status === 'fulfilled')).toHaveLength(2);
  });

  test('the list has working links first, then the newest, each with its state', async () => {
    const gone = await makeUser(db, { role: 'lab', isActive: false });
    const working = await insertLink({ lastUsedAt: later(-29 * DAY) });
    const off = await insertLink({ revokedAt: later(-29 * DAY) });
    const expired = await insertLink({ createdAt: later(-31 * DAY) });
    const noAccess = await insertLink({ userId: gone.id });
    const noArea = await insertLink({ userId: doctor.id });
    const newest = await insertLink({ userId: front.id, label: 'New' });
    const rows = await listAssistantLinks(db, owner);
    expect(rows.map(({ id, state }) => [id, state])).toEqual([
      [newest.id, 'working'],
      [working.id, 'working'],
      [noArea.id, 'no_access'],
      [noAccess.id, 'no_access'],
      [expired.id, 'expired'],
      [off.id, 'off'],
    ]);
    expect(rows[0]).toEqual({
      ...{ id: newest.id, label: 'New', state: 'working', isExtended: false },
      areas: ['patients', 'prescriptions'],
      more: OF_DESK,
      ...{ personName: front.name, personRole: 'front_desk' },
      ...{ createdAt: newest.createdAt, lastUsedAt: null },
    });
  });

  test('links off or expired for over 30 days are left out of the list', async () => {
    await insertLink({ revokedAt: later(-31 * DAY) });
    await insertLink({ lastUsedAt: later(-61 * DAY) });
    const listed = await insertLink({ lastUsedAt: later(-59 * DAY) });
    expect(await listAssistantLinks(db, owner)).toMatchObject([
      { id: listed.id, state: 'expired' },
    ]);
  });

  test('turning off is done and logged once, and needs a link that exists', async () => {
    const other = await makeActor(db, 'owner');
    const { id } = await make(pharm);
    await revokeAssistantLink(db, owner, { linkId: id });
    const { revokedAt } = await rowOf(id);
    await revokeAssistantLink(db, other, { linkId: id });
    expect(await rowOf(id)).toMatchObject({ revokedAt, revokedBy: owner.id });
    const isRevoke = eq(auditLog.action, 'assistant_link.revoke');
    expect(await db.$count(auditLog, isRevoke)).toBe(1);
    const unknown = revokeAssistantLink(db, owner, { linkId: 999_999 });
    await expect(unknown).rejects.toThrow(new NotFoundError('Link not found.'));
  });
});

describe('letting a link answer questions and change visits', () => {
  const areasOf = async (token: string) => {
    const result = await openLink(db, token);
    if (result === null || typeof result === 'string') throw new Error(`Got ${result}`);
    return result.link.areas;
  };
  const saidOf = async (linkId: number) => {
    const { entries } = await auditTrail(db, owner, { page: 1 });
    return entries
      .filter(({ entityId, action }) => entityId === linkId && action !== 'login')
      .map(auditSentence);
  };

  test('a link cannot until the owner lets it, and then until the owner stops it', async () => {
    const link = await make(front);
    const base = ['patients', 'prescriptions'];
    expect(await areasOf(tokenOf(link))).toEqual(base);
    const set = (isExtended: boolean) =>
      setLinkExtended(db, owner, { linkId: link.id, isExtended });
    await set(false);
    await set(true);
    await set(true);
    expect(await areasOf(tokenOf(link))).toEqual([...base, ...OF_DESK]);
    expect((await rowOf(link.id)).extendedBy).toBe(owner.id);
    expect(await listAssistantLinks(db, owner)).toMatchObject([
      { isExtended: true, areas: [...base, ...OF_DESK], more: OF_DESK },
    ]);
    await set(false);
    expect(await areasOf(tokenOf(link))).toEqual(base);
    expect((await rowOf(link.id)).revokedAt).toBeNull();
    const name = `Helper for ${front.name}`;
    // Setting what is so already is not logged.
    expect(await saidOf(link.id)).toEqual([
      `Stopped the assistant link ${name} from answering questions and changing visits`,
      `Let the assistant link ${name} answer questions and change visits`,
      `Made the assistant link ${name}`,
    ]);
  });

  test('it can be allowed when the link is made, which the log says too', async () => {
    const input = { userId: lab.id, label: 'Helper', isExtended: true };
    const link = await createAssistantLink(db, owner, input);
    expect(await areasOf(tokenOf(link))).toContain('find_patients');
    expect(await saidOf(link.id)).toHaveLength(2);
  });

  test('with a new role it has what that role may', async () => {
    const person = await makeActor(db, 'front_desk');
    const link = await make(person);
    await setLinkExtended(db, owner, { linkId: link.id, isExtended: true });
    const become = (role: 'lab' | 'doctor') =>
      db.update(users).set({ role }).where(eq(users.id, person.id));
    await become('lab');
    expect(await areasOf(tokenOf(link))).toEqual([
      ...['patients', 'prescriptions', 'day', 'find_patients'],
    ]);
    await become('doctor');
    expect(await openLink(db, tokenOf(link))).toBeNull();
  });

  test('a link that is off or does not exist cannot be allowed anything', async () => {
    const { id } = await make(front);
    await revokeAssistantLink(db, owner, { linkId: id });
    const allow = (linkId: number) =>
      setLinkExtended(db, owner, { linkId, isExtended: true });
    await expect(allow(id)).rejects.toThrow(
      new ConflictError('This link is turned off.')
    );
    await expect(allow(999_999)).rejects.toThrow(new NotFoundError('Link not found.'));
    expect((await rowOf(id)).extendedAt).toBeNull();
  });

  test('500 names in 24 hours, one entry in the log for them', async () => {
    const link = await opened(front);
    const start = later(0);
    const at = (ms: number) => new Date(start.getTime() + ms);
    const isNames = eq(auditLog.action, 'assistant_link.names');
    const logged = await db.$count(auditLog, isNames);
    await countNames(db, link, 0, start);
    expect(await db.$count(auditLog, isNames)).toBe(logged);
    await countNames(db, link, 300, start);
    await countNames(db, link, 199, at(HOUR));
    const refused = countNames(db, link, 2, at(2 * HOUR));
    await expect(refused).rejects.toThrow(
      'This link has shown 500 names of patients in 24 hours, the most it may. Look in the app.'
    );
    await countNames(db, link, 1, at(2 * HOUR));
    await expect(countNames(db, link, 1, at(DAY - 1))).rejects.toThrow('500 names');
    expect(await db.$count(auditLog, isNames)).toBe(logged + 1);
    // Another link counts for itself.
    await countNames(db, await opened(front), 10, at(2 * HOUR));
    await countNames(db, link, 500, at(DAY + 1));
    expect(await db.$count(auditLog, isNames)).toBe(logged + 3);
    await expect(countNames(db, link, 1, at(DAY + 2))).rejects.toThrow('500 names');
  });
});

/** Not `toHaveProperty('link')`, which every string passes: 'expired'.link is a function. */
const OPEN = { link: {} };

describe('opening a link', () => {
  test('gives the person with their rights, and notes the use', async () => {
    const link = await make(pharm, 'Instinct');
    const now = later(HOUR);
    expect(await openLink(db, tokenOf(link), now)).toEqual({
      link: {
        ...{ linkId: link.id, label: 'Instinct', clinicName: 'Test Clinic' },
        areas: ['stock', 'patients', 'prescriptions'],
        actor: { ...(await session.loadActor(db, pharm.id)), assistantLinkId: link.id },
      },
    });
    expect((await rowOf(link.id)).lastUsedAt).toEqual(now);
  });

  test('a new role counts from the next request on; a temporary password stops nothing', async () => {
    const person = await makeActor(db, 'pharmacy');
    const token = tokenOf(await make(person));
    const change = (values: Partial<typeof users.$inferInsert>) =>
      db.update(users).set(values).where(eq(users.id, person.id));
    await change({ role: 'lab', mustChangePassword: true });
    expect(await openLink(db, token)).toMatchObject({
      link: { areas: ['patients', 'prescriptions'], actor: { role: 'lab' } },
    });
    await change({ role: 'doctor' });
    expect(await openLink(db, token)).toBeNull();
  });

  test('a wrong token opens nothing', async () => {
    await make(pharm);
    expect(await openLink(db, 'A'.repeat(43))).toBeNull();
  });

  test('a malformed token is refused without asking the database', async () => {
    const token = tokenOf(await make(pharm));
    const untouchable = new Proxy({} as Db, {
      get() {
        throw new Error('The database was asked');
      },
    });
    const short = token.slice(1);
    for (const text of ['', short, `${token}A`, `${token}\n`, `${short}%`]) {
      expect(await openLink(untouchable, text)).toBeNull();
    }
    await expect(openLink(untouchable, token)).rejects.toThrow('The database was asked');
  });

  test('a link that is turned off opens nothing from the next request on', async () => {
    const link = await make(pharm);
    expect(await openLink(db, tokenOf(link))).toMatchObject({
      link: { linkId: link.id },
    });
    await revokeAssistantLink(db, owner, { linkId: link.id });
    expect(await openLink(db, tokenOf(link))).toBeNull();
    // Also once it would have expired.
    expect(await openLink(db, tokenOf(link), later(31 * DAY))).toBeNull();
  });

  test('a link turned off while it is being opened does not open', async () => {
    const link = await make(pharm);
    const real = await vi.importActual<typeof session>('@/auth/session');
    vi.mocked(session.loadActor).mockImplementationOnce(async (...args) => {
      await revokeAssistantLink(db, owner, { linkId: link.id });
      return real.loadActor(...args);
    });
    expect(await openLink(db, tokenOf(link))).toBeNull();
    expect((await rowOf(link.id)).lastUsedAt).toBeNull();
  });

  test('the link of a person who lost access opens nothing', async () => {
    const person = await makeActor(db, 'pharmacy');
    const token = tokenOf(await make(person));
    await db.update(users).set({ isActive: false }).where(eq(users.id, person.id));
    expect(await openLink(db, token)).toBeNull();
    expect(await openLink(db, token, later(31 * DAY))).toBeNull();
  });

  test('after 31 days without use a link has expired, and stays so', async () => {
    const link = await make(pharm);
    for (const days of [31, 31, 400]) {
      expect(await openLink(db, tokenOf(link), later(days * DAY))).toBe('expired');
    }
    expect(await rowOf(link.id)).toMatchObject({ lastUsedAt: null, windowCount: 0 });
  });

  test('a use on day 29 moves the end by 30 days', async () => {
    const token = tokenOf(await make(pharm));
    expect(await openLink(db, token, later(29 * DAY))).toMatchObject(OPEN);
    expect(await openLink(db, token, later(58 * DAY))).toMatchObject(OPEN);
    expect(await openLink(db, token, later(89 * DAY))).toBe('expired');
  });

  // At the same time, so that with TEST_DATABASE_URL a lost count shows.
  test('request 121 in ten minutes is refused, and after them the count starts again', async () => {
    const token = tokenOf(await make(pharm));
    const other = tokenOf(await make(pharm));
    const start = Date.now();
    const at = (ms: number) => openLink(db, token, new Date(start + ms));
    const results = await Promise.all(Array.from({ length: 121 }, () => at(0)));
    expect(results.filter((result) => result === 'limited')).toHaveLength(1);
    expect(await at(9 * MINUTE)).toBe('limited');
    expect(await openLink(db, other)).toMatchObject(OPEN);
    expect(await at(11 * MINUTE)).toMatchObject(OPEN);
    expect(await at(12 * MINUTE)).toMatchObject(OPEN);
  });
});

const CONTENT = { supplier: 'Sample Distributors', changes: [{ type: 'stock' }] };
type Draft = Parameters<typeof keepDraft>[2];
/** Prepares a draft and returns its id. */
async function keep(link: OpenedLink, values: Partial<Draft> = {}, now?: Date) {
  const id = randomUUID();
  const draft = { id, content: CONTENT, items: 1, patients: 0, lookAlikes: [] };
  await db.transaction(async (tx) => {
    await holdLink(tx, link);
    await keepDraft(tx, link, { ...draft, ...values }, now);
  });
  return id;
}
const RESULT = { text: 'Saved.', structured: { saved: true } };
/** What saving comes to, without the changes themselves. */
const save = (link: OpenedLink, id: string, now?: Date) =>
  db.transaction(async (tx) => {
    const draft = await takeDraft(tx, link, id, now);
    if (draft && typeof draft === 'object' && 'content' in draft) {
      await finishDraft(tx, id, RESULT);
    }
    return draft;
  });
const draftOf = async (id: string) =>
  (await db.select().from(assistantDrafts).where(eq(assistantDrafts.id, id)))[0];

describe('drafts', () => {
  test('a draft is saved once, and saving it again gives the first result', async () => {
    const link = await opened(pharm);
    const lookAlikes = ['TST-000001'];
    const id = await keep(link, { lookAlikes });
    expect(await save(link, id)).toEqual({ content: CONTENT, lookAlikes });
    expect(await draftOf(id)).toMatchObject({ content: null, result: RESULT });
    expect(await save(link, id)).toEqual({ saved: RESULT });
    // Also when it could no longer be saved for the first time.
    expect(await save(link, id, later(31 * MINUTE))).toEqual({ saved: RESULT });
  });

  // Several connections at once: shows a race only with TEST_DATABASE_URL.
  test('of two saves at the same time only one gets the draft', async () => {
    const link = await opened(pharm);
    const id = await keep(link);
    const results = await Promise.allSettled([save(link, id), save(link, id)]);
    const got = results.map((result) =>
      result.status === 'fulfilled' ? result.value : result.reason.message
    );
    expect(got).toContainEqual({ content: CONTENT, lookAlikes: [] });
    // The other came while the first was at work, or after it.
    const other = got.find((value) => !Object.hasOwn(Object(value), 'content'));
    expect([
      { saved: RESULT },
      'This link is still busy with another request. Wait a moment and try again.',
    ]).toContainEqual(other);
  });

  test('a save that fails leaves the draft to be saved again', async () => {
    const link = await opened(pharm);
    const id = await keep(link);
    const failed = db.transaction(async (tx) => {
      await takeDraft(tx, link, id);
      throw new Error('stop');
    });
    await expect(failed).rejects.toThrow('stop');
    expect(await save(link, id)).toMatchObject({ content: CONTENT });
  });

  test('an unknown draft and that of another link are not found', async () => {
    const link = await opened(pharm);
    const id = await keep(await opened(pharm));
    expect(await save(link, id)).toBeNull();
    expect(await save(link, randomUUID())).toBeNull();
    expect(await draftOf(id)).toMatchObject({ savedAt: null, content: CONTENT });
  });

  test('a draft can be saved for 30 minutes', async () => {
    const [link, slow] = [await opened(pharm), await opened(pharm)];
    const now = new Date();
    const [first, second] = [await keep(link, {}, now), await keep(slow, {}, now)];
    const at = (minutes: number) => new Date(now.getTime() + minutes * MINUTE);
    expect(await save(link, first, at(29))).toHaveProperty('content');
    expect(await save(slow, second, at(31))).toBe('expired');
    expect(await draftOf(second)).toMatchObject({ savedAt: null });
  });

  test('a new draft ends the one before, for this link only', async () => {
    const [link, other] = [await opened(pharm), await opened(pharm)];
    const saved = await keep(link);
    await save(link, saved);
    const others = await keep(other);
    const first = await keep(link);
    // A refused one ends nothing.
    await expect(keep(link, { items: 501 })).rejects.toThrow('500 changes');
    expect(await draftOf(first)).toMatchObject({ content: CONTENT });

    const now = new Date();
    const second = await keep(link, {}, now);
    expect(await draftOf(first)).toMatchObject({ content: null, expiresAt: now });
    expect(await save(link, first)).toBe('expired');
    // Nor on a server whose clock is behind.
    expect(await save(link, first, new Date(now.getTime() - 1000))).toBe('expired');
    expect(await save(link, second)).toMatchObject({ content: CONTENT });
    expect(await save(link, saved)).toEqual({ saved: RESULT });
    expect(await save(other, others)).toMatchObject({ content: CONTENT });
  });

  test('cleaning empties the expired drafts of all links and deletes those older than 24 hours', async () => {
    const link = await opened(pharm);
    const old = await keep(link, {}, later(-25 * HOUR));
    const saved = await keep(link, {}, later(-HOUR));
    await save(link, saved, later(-HOUR));
    const expired = await keep(link, {}, later(-31 * MINUTE));
    const fresh = await keep(await opened(pharm), {}, later(-20 * MINUTE));
    const ofOff = await opened(front);
    const othersOld = await keep(ofOff, {}, later(-25 * HOUR));
    const others = await keep(ofOff, {}, later(-31 * MINUTE));
    await db.update(assistantLinks).set({ revokedAt: new Date() });

    await cleanDrafts(db);
    for (const id of [old, othersOld]) expect(await draftOf(id)).toBeUndefined();
    for (const id of [expired, others]) {
      expect(await draftOf(id)).toMatchObject({ content: null, result: null });
    }
    expect(await draftOf(fresh)).toMatchObject({ content: CONTENT });
    expect(await draftOf(saved)).toMatchObject({ result: RESULT });
    expect(await save(link, expired)).toBe('expired');
  });

  test('turning a link off empties its draft, and none is kept after that', async () => {
    const [link, other] = [await opened(front), await opened(front)];
    const saved = await keep(link);
    await save(link, saved);
    const [id, others] = [await keep(link), await keep(other)];
    await revokeAssistantLink(db, owner, { linkId: link.linkId });
    expect(await draftOf(id)).toMatchObject({ content: null, savedAt: null });
    expect(await draftOf(saved)).toMatchObject({ result: RESULT });
    expect(await draftOf(others)).toMatchObject({ content: CONTENT });
    // Of a `prepare` that was let in before.
    await expect(keep(link)).rejects.toThrow('This link was turned off.');
    expect(await db.$count(assistantDrafts)).toBe(3);
  });

  test('a link prepares 60 drafts an hour', async () => {
    const link = await opened(pharm);
    const now = new Date();
    for (let i = 0; i < 60; i++) await keep(link, {}, now);
    await expect(keep(link, {}, now)).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'Too many drafts in the last hour. Wait a little and try again.',
    });
    await expect(keep(await opened(pharm), {}, now)).resolves.toBeTruthy();
    await expect(keep(link, {}, later(61 * MINUTE))).resolves.toBeTruthy();
  });

  test('a link checks 100 new patients in 24 hours, saved or not', async () => {
    const link = await opened(front);
    for (let i = 0; i < 9; i++) await keep(link, { patients: 10 });
    const refusal =
      'This link has checked 100 patients in 24 hours, the most it may. Do the others in the app.';
    await expect(keep(link, { patients: 11 })).rejects.toThrow(refusal);
    await keep(link, { patients: 10 });
    await expect(keep(link, { patients: 1 }, later(23 * HOUR))).rejects.toThrow(refusal);
    await expect(keep(link, { patients: 0 })).resolves.toBeTruthy();
    await expect(keep(link, { patients: 10 }, later(25 * HOUR))).resolves.toBeTruthy();
  });

  const TOO_MANY_SAVED = 'This link has saved 500 changes in 24 hours, the most it may.';

  test('a link saves 500 changes in 24 hours; what is not saved does not count', async () => {
    const link = await opened(pharm);
    await keep(link, { items: 100 });
    for (let i = 0; i < 4; i++) await save(link, await keep(link, { items: 100 }));
    await expect(keep(link, { items: 101 })).rejects.toThrow(TOO_MANY_SAVED);
    await save(link, await keep(link, { items: 100 }));
    await expect(keep(link, {}, later(23 * HOUR))).rejects.toThrow(TOO_MANY_SAVED);
    await expect(keep(link, {}, later(25 * HOUR))).resolves.toBeTruthy();
  });

  // Several connections at once: shows a race only with TEST_DATABASE_URL.
  test('drafts prepared side by side cannot save more than 500 changes together', async () => {
    const link = await opened(pharm);
    for (let i = 0; i < 4; i++) await save(link, await keep(link, { items: 100 }));
    const kept = await Promise.allSettled(
      Array.from({ length: 7 }, () => keep(link, { items: 100 }))
    );
    const ids = kept.flatMap((one) => (one.status === 'fulfilled' ? [one.value] : []));
    expect(ids).not.toHaveLength(0);
    for (const id of ids) await save(link, id);
    const rows = await db.select().from(assistantDrafts);
    const saved = rows.filter(({ savedAt }) => savedAt !== null);
    expect(saved.map(({ items }) => items)).toEqual([100, 100, 100, 100, 100]);
  });
});

test('the audit log names the link behind an entry, and says what was done', async () => {
  const link = await opened(pharm);
  const patient = await createPatient(db, link.actor, {
    ...{ name: 'Asha Rao', sex: 'female', birth: { years: 34 } },
  });
  await revokeAssistantLink(db, owner, { linkId: link.linkId });
  const { entries } = await auditTrail(db, owner, { page: 1 });
  const about = `Helper for ${pharm.name}`;
  expect(
    entries.map((entry) => [
      auditSentence(entry),
      ...[entry.byName, entry.viaLink, auditHref(entry)],
    ])
  ).toEqual([
    [`Turned off the assistant link ${about}`, owner.name, null, null],
    [
      `Registered patient ${patient.uhid}`,
      ...[pharm.name, 'Helper', `/patients/${patient.id}`],
    ],
    [`Made the assistant link ${about}`, owner.name, null, null],
  ]);
  expect(entries[2]!.detail).toEqual({ userId: pharm.id });
});
