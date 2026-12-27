import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { Db } from '@/db/client';
import { numberSeries } from '@/db/schema';
import { nextNumber, type Series } from '@/services/number-series';
import { createTestDb, type TestDb } from '../helpers/db';

const SERIES: Series[] = ['OPD', 'IPD', 'PH', 'LAB', 'RCP', 'ADM'];
/** The last and the first second of a financial year, in India. */
const OLD_YEAR = new Date('2027-03-31T23:59:59+05:30');
const NEW_YEAR = new Date('2027-04-01T00:00:00+05:30');

let testDb: TestDb;
let db: Db;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
});
afterAll(() => testDb.close());
beforeEach(() => db.delete(numberSeries));

const take = (series: Series, at: Date) =>
  db.transaction((tx) => nextNumber(tx, series, at));

test('an unused clinic starts every series at 1', async () => {
  for (const series of SERIES) {
    expect(await take(series, NEW_YEAR)).toBe(`${series}/27-28/000001`);
  }
});

test('the count goes on in a new financial year, each series from its own last number', async () => {
  const last = SERIES.map((series, i) => ({ series, fy: '26-27', lastNo: 89 + i }));
  // A year before that, which must not count.
  await db
    .insert(numberSeries)
    .values([...last, { series: 'OPD', fy: '25-26', lastNo: 12 }]);
  for (const { series, lastNo } of last) {
    const number = (more: number) => String(lastNo + more).padStart(6, '0');
    expect(await take(series, OLD_YEAR)).toBe(`${series}/26-27/${number(1)}`);
    expect(await take(series, NEW_YEAR)).toBe(`${series}/27-28/${number(2)}`);
    expect(await take(series, NEW_YEAR)).toBe(`${series}/27-28/${number(3)}`);
  }
});

// Two connections at once: shows a race only with TEST_DATABASE_URL.
test.each([
  ['is saved', false, ['OPD/27-28/000090', 'OPD/27-28/000091']],
  ['fails and gives its number back', true, ['OPD/27-28/000090', 'OPD/27-28/000090']],
] as const)(
  "a second bill waits for the new year's first one, which %s",
  async (_, isFailing, expected) => {
    await db.insert(numberSeries).values({ series: 'OPD', fy: '26-27', lastNo: 89 });
    const taken = Promise.withResolvers<string>();
    const mayEnd = Promise.withResolvers<void>();
    const first = db
      .transaction(async (tx) => {
        taken.resolve(await nextNumber(tx, 'OPD', NEW_YEAR));
        await mayEnd.promise;
        if (isFailing) throw new Error('The bill could not be saved.');
      })
      .catch(() => {});
    const numbers = [await taken.promise];

    let isSecondDone = false;
    const second = take('OPD', NEW_YEAR).finally(() => (isSecondDone = true));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(isSecondDone).toBe(false);
    mayEnd.resolve();
    await first;
    numbers.push(await second);
    expect(numbers).toEqual(expected);
  }
);

test('many bills at once on the first of April get numbers without a gap', async () => {
  await db.insert(numberSeries).values({ series: 'OPD', fy: '26-27', lastNo: 89 });
  const numbers = await Promise.all(
    Array.from({ length: 15 }, () => take('OPD', NEW_YEAR))
  );
  expect(numbers.sort()).toEqual(
    Array.from({ length: 15 }, (_, i) => `OPD/27-28/${String(90 + i).padStart(6, '0')}`)
  );
});
