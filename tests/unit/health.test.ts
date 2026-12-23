import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { GET } from '@/app/api/health/route';
import { getDb } from '@/db/client';
import { createTestDb, type TestDb } from '../helpers/db';

vi.mock('@/db/client', () => ({ getDb: vi.fn() }));

const KEY = 'right-key';
let testDb: TestDb;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(() => testDb.close());
beforeEach(() => {
  vi.stubEnv('HEALTH_KEY', KEY);
  vi.mocked(getDb).mockReset().mockResolvedValue(testDb.db);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function health(key?: string) {
  const response = await GET(
    new Request('http://localhost/api/health', {
      headers: key === undefined ? {} : { 'x-health-key': key },
    })
  );
  return { status: response.status, body: await response.json() };
}

test('the right key also checks the database', async () => {
  expect(await health(KEY)).toEqual({ status: 200, body: { ok: true, db: true } });
});

test.each([
  ['no key', undefined],
  ['a wrong key', 'wrong-key'],
  ['an empty key', ''],
])('%s never touches the database', async (_name, key) => {
  expect(await health(key)).toEqual({ status: 200, body: { ok: true } });
  expect(getDb).not.toHaveBeenCalled();
});

test('an empty key is not accepted when the server has none', async () => {
  vi.stubEnv('HEALTH_KEY', '');
  expect(await health('')).toEqual({ status: 200, body: { ok: true } });
  expect(getDb).not.toHaveBeenCalled();
});

test('an unreachable database gives 503 and no error text', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(getDb).mockResolvedValue({
    execute: () => testDb.db.execute(sql`select * from no_such_table`),
  } as never);
  expect(await health(KEY)).toEqual({ status: 503, body: { ok: false, db: false } });
  expect(log).toHaveBeenCalledOnce();
});
