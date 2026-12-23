import { afterEach, beforeEach, expect, type MockInstance, test, vi } from 'vitest';
import { csvRoute } from '@/app/(app)/reports/csv-route';
import { searchRoute } from '@/app/api/search-route';
import { ForbiddenError } from '@/domain/errors';

vi.mock('@/auth/session', () => ({
  requireUser: async () => ({ id: 7, role: 'front_desk', name: 'Meera' }),
}));
vi.mock('@/db/client', () => ({ getDb: async () => ({}) }));

const NAME = 'Zebra Canary 9876501234';
let log: MockInstance<typeof console.error>;
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const post = (body: string) =>
  new Request('http://clinic.test/api/search', { method: 'POST', body });
/** As drizzle does it: the message quotes the values of the query. */
const failing = async () => {
  throw new Error(`Failed query: select 1\nparams: ${NAME}`);
};

test('a search gets the typed text and answers with what was found', async () => {
  const POST = searchRoute(async (_db, actor, text) => [`${actor.name}: ${text}`]);
  const response = await POST(post(JSON.stringify({ q: NAME })));
  expect(await response.json()).toEqual([`Meera: ${NAME}`]);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
});

test('a search without a text is refused', async () => {
  const search = vi.fn(async () => []);
  for (const body of ['', '{}', '{"q":1}']) {
    expect((await searchRoute(search)(post(body))).status).toBe(400);
  }
  expect(search).not.toHaveBeenCalled();
});

test('a failure keeps patient details out of the log and the answer', async () => {
  const answers = [
    await searchRoute(failing)(post(JSON.stringify({ q: NAME }))),
    await csvRoute(failing)(new Request('http://clinic.test/csv')),
  ];
  for (const response of answers) {
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('Zebra');
  }
  expect(log).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(log.mock.calls)).not.toContain('Zebra');
});

test('the wrong role gets 403', async () => {
  const forbidden = async () => {
    throw new ForbiddenError();
  };
  expect((await searchRoute(forbidden)(post('{"q":"a"}'))).status).toBe(403);
  expect(log).not.toHaveBeenCalled();
});
