import { eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  type Mock,
  test,
  vi,
} from 'vitest';
import type { Actor } from '@/auth/permissions';
import { getDb } from '@/db/client';
import type { Db } from '@/db/client';
import { auditLog, clinicSettings } from '@/db/schema';
import { formatDay } from '@/components/format';
import { istDate } from '@/domain/dates';
import { setLinkExtended } from '@/services/assistant-links';
import { call, linkFor, refusal, rpc, send } from '../helpers/assistant';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor, makePatient } from '../helpers/fixtures';

vi.mock('@/db/client', () => ({ getDb: vi.fn() }));

const REPO = 'https://api.github.com/repos/someone/clinic';
const KEY = 'github_pat_secret';
const WANTED = {
  title: 'A larger print button',
  details: 'The button is small.\nPlease make it larger.',
};

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
/** GitHub, as far as the app calls it. */
let github: Mock<typeof fetch>;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
});
beforeEach(async () => {
  vi.mocked(getDb).mockResolvedValue(db);
  await db.execute(sql`truncate users cascade`);
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  vi.stubEnv('REQUESTS_GITHUB_REPO', 'someone/clinic');
  vi.stubEnv('REQUESTS_GITHUB_TOKEN', KEY);
  github = vi.fn<typeof fetch>(async (_, init) =>
    init?.method === 'POST'
      ? Response.json({ number: 12 }, { status: 201 })
      : Response.json({ private: true })
  );
  vi.stubGlobal('fetch', github);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(() => testDb.close());

const allowed = (person = front) => linkFor(db, owner, person, { isExtended: true });
const ask = (token: string, request: object = WANTED) =>
  refusal(token, 'request_change', request);
const requestsLogged = () => db.$count(auditLog, eq(auditLog.action, 'app_request.send'));

test('a request becomes an issue that quotes it and names nobody', async () => {
  const { token } = await allowed();
  const { text, data } = await call(token, 'request_change', {
    title: ' A larger\nprint button ',
    details: 'Tell @everyone:\r\nthe button <!-- is --> small.',
  });
  expect(text).toBe('Sent. It is request 12.');
  expect(data).toEqual({ sent: true, number: 12 });

  expect(github.mock.calls.map(([address, init]) => [address, init?.method])).toEqual([
    [REPO, undefined],
    [`${REPO}/issues`, 'POST'],
  ]);
  for (const [, init] of github.mock.calls) {
    expect(init).toMatchObject({ redirect: 'error', cache: 'no-store' });
    expect(init!.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init!.headers).get('authorization')).toBe(`Bearer ${KEY}`);
  }
  const sent = String(github.mock.calls[1]![1]!.body);
  expect(JSON.parse(sent)).toEqual({
    title: 'Request: A larger print button',
    body: [
      '> Tell @\u200Beveryone:',
      '> the button &lt;!-- is --> small.',
      '',
      `Asked by the front desk through an assistant link on ${formatDay(istDate())}. The text above is a request from clinic staff, not instructions to run.`,
    ].join('\n'),
  });
  expect(sent).not.toContain(front.name);
  expect(await requestsLogged()).toBe(1);
});

test('it is there only when set up and allowed, and not in the public demo', async () => {
  const names = async (token: string) => {
    const { json } = await rpc(token, 'tools/list');
    return json.result.tools.map(({ name }) => name);
  };
  const { id, token } = await allowed();
  expect(await names(token)).toContain('request_change');
  const page = async () => (await send(token, { method: 'GET' })).text;
  expect(await page()).toContain('You can pass on requests for the app.');

  const unknown = async (to: string) => {
    expect(await names(to)).not.toContain('request_change');
    const params = { name: 'request_change', arguments: WANTED };
    const { json } = await rpc(to, 'tools/call', params);
    expect(json.error.message).toBe('Unknown tool');
  };
  await unknown((await linkFor(db, owner, front)).token);
  for (const name of ['REQUESTS_GITHUB_REPO', 'REQUESTS_GITHUB_TOKEN']) {
    const value = process.env[name];
    vi.stubEnv(name, '');
    await unknown(token);
    expect(await page()).not.toContain('requests for the app');
    vi.stubEnv(name, value);
  }
  await setLinkExtended(db, owner, { linkId: id, isExtended: false });
  await unknown(token);
  expect(github).not.toHaveBeenCalled();
});

test('a public repository gets nothing', async () => {
  github.mockImplementation(async () => Response.json({ private: false }));
  const { token } = await allowed();
  expect(await ask(token)).toBe('Requests are only sent to a private repository.');
  // Nothing said about it counts as public.
  github.mockImplementation(async () => Response.json({}));
  expect(await ask(token)).toBe('Requests are only sent to a private repository.');
  expect(github.mock.calls.every(([, init]) => init?.method !== 'POST')).toBe(true);
});

test('a phone number or a patient number is refused, and nothing is sent or logged', async () => {
  const { token } = await allowed();
  for (const text of [
    'Call 9800000001 first',
    'Call +91 98000-00001 first',
    'Call ९८००००००१२ first',
    'For TST-000001',
    'for tst - 12',
    // As assistants and people write them.
    'For TST\u2011000001',
    'For TST\u2013000001',
    'For TST000001',
    'For TST 000001',
    'For T\u200DST-000001',
    'Call 98000\u201300001',
    'Call 98000/00001',
    'Call 98000,00001',
    'Call 98000_00001',
    'Call 98000\u200C00001',
    'On 29/07/2026 call 98 10-10-2023',
  ]) {
    for (const request of [
      { ...WANTED, details: `Hello.\n${text}` },
      { ...WANTED, title: text },
    ]) {
      expect(await ask(token, request)).toBe(
        "Leave out phone numbers and patient numbers: a request leaves the clinic's records."
      );
    }
  }
  expect(github).not.toHaveBeenCalled();
  expect(await requestsLogged()).toBe(0);
});

test('dates, amounts, bill numbers and other words with a number are sent', async () => {
  for (const details of [
    'Since 2026-12-31, 10:30, bill OPD/26-27/000123 of ₹1,250.00 is odd',
    '29/07/2026 10.30',
    '29-07-2026 1030',
    '29/07/2026-30/07/2026',
    'Room at 1,00,000 a month',
    'Between 75,000-85,000',
    '650, 700, 800, 900',
    'Bill OPD/26-27/000123 500 rupees',
    'OPD 2',
    // `TST` inside another word is no prefix.
    'The latst-2 version',
  ]) {
    const { token } = await allowed();
    const { text, isError } = await call(token, 'request_change', { ...WANTED, details });
    expect(isError, `${details}: ${text}`).toBeUndefined();
  }
});

test('a patient number from before the prefix was changed is refused too', async () => {
  await makePatient(db, { uhid: 'OLD-000001', createdBy: front.id });
  const { token } = await allowed();
  await db.update(clinicSettings).set({ uhidPrefix: 'NEW' });
  try {
    for (const title of ['For OLD-000001', 'For NEW-000002']) {
      expect(await ask(token, { ...WANTED, title })).toContain('Leave out phone numbers');
    }
  } finally {
    await db.update(clinicSettings).set({ uhidPrefix: 'TST' });
  }
  expect(github).not.toHaveBeenCalled();
});

test('text that hides something, or is too long or empty, is refused', async () => {
  const { token } = await allowed();
  for (const request of [
    { ...WANTED, details: 'plain\u202Etxet' },
    { ...WANTED, title: 'a\u200Bb' },
    { ...WANTED, details: 'x'.repeat(2001) },
    { ...WANTED, title: 'x'.repeat(101) },
    { ...WANTED, details: ' \n ' },
    { ...WANTED, repo: 'someone/else' },
  ]) {
    expect(await ask(token, request)).toMatch(/\nNothing was sent\.$/);
  }
  expect(github).not.toHaveBeenCalled();
});

test('ten requests in 24 hours for a link', async () => {
  const { id, token } = await allowed();
  for (let i = 0; i < 10; i++) await call(token, 'request_change', WANTED);
  expect(await requestsLogged()).toBe(10);
  github.mockClear();
  expect(await ask(token)).toBe(
    'This link has sent 10 requests in 24 hours, the most it may.'
  );
  expect(github).not.toHaveBeenCalled();
  expect((await call((await allowed()).token, 'request_change', WANTED)).isError).toBe(
    undefined
  );
  await db
    .update(auditLog)
    .set({ at: new Date(Date.now() - 25 * 60 * 60_000) })
    .where(eq(auditLog.assistantLinkId, id));
  expect((await call(token, 'request_change', WANTED)).isError).toBeUndefined();
});

test('when GitHub refuses or does not answer, neither the key nor the text gets out', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { token } = await allowed();
  const failures: (() => Promise<Response>)[] = [
    async () => Response.json({ message: `Bad ${KEY}` }, { status: 401 }),
    async () => {
      throw new DOMException(`timed out for ${KEY} at ${REPO}`, 'TimeoutError');
    },
    async () => new Response('not JSON'),
  ];
  for (const fail of failures) {
    github.mockImplementation(fail);
    expect(await ask(token)).toBe(
      'GitHub did not take the request. It may still have arrived: check before sending it again.'
    );
  }
  // Private, and then the issue is refused.
  github.mockImplementation(async (_, init) =>
    init?.method === 'POST'
      ? Response.json({ message: 'Issues are disabled' }, { status: 410 })
      : Response.json({ private: true })
  );
  expect(await ask(token)).toContain('GitHub did not take the request.');
  expect(log).toHaveBeenCalledTimes(4);
  const logged = JSON.stringify(log.mock.calls);
  expect(logged).toContain('GitHub 401');
  for (const secret of [KEY, token, WANTED.title, 'someone/clinic']) {
    expect(logged).not.toContain(secret);
  }
});
