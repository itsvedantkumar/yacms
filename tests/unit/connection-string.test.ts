import { expect, test } from 'vitest';
import { connectionStringFor } from '@/db/connection-string';

const REMOTE = 'postgres://u:p%40ss@db.example.com:5432/clinic';

test.each(['', '?sslmode=prefer', '?sslmode=no-verify', '?sslmode=require'])(
  'a database elsewhere given as %j is reached with a checked certificate',
  (query) => {
    expect(connectionStringFor(REMOTE + query)).toBe(`${REMOTE}?sslmode=verify-full`);
  }
);

test('other settings in the address are kept', () => {
  const url = connectionStringFor(`${REMOTE}?channel_binding=require&sslmode=require`);
  expect(url).toBe(`${REMOTE}?channel_binding=require&sslmode=verify-full`);
});

test.each([
  'postgres://u:p@localhost:5432/clinic',
  'postgres://u:p@127.0.0.1:5432/clinic',
  `${REMOTE}?sslmode=disable`,
])('%s is left as it is', (url) => {
  expect(connectionStringFor(url)).toBe(url);
});
