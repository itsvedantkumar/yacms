import { inspect } from 'node:util';
import { expect, test } from 'vitest';
import { connectionStringFor, isLocalDatabase } from '@/db/connection-string';

const REMOTE = 'postgres://u:p%40ss@db.example.com:5432/clinic';

test.each(['', '?sslmode=prefer', '?sslmode=no-verify', '?sslmode=require'])(
  'a database elsewhere given as %j is reached with a checked certificate',
  (query) => {
    expect(connectionStringFor(REMOTE + query)).toBe(`${REMOTE}?sslmode=verify-full`);
  }
);

test.each([
  'postgres://u:hunter2#x@db.example.com/clinic',
  'postgres://u:hunter2/x@db.example.com/clinic',
  'hunter2',
  'socket:hunter2',
])('a wrong address (%#) is refused without quoting the password', (url) => {
  let error: unknown;
  try {
    connectionStringFor(url);
  } catch (thrown) {
    error = thrown;
  }
  expect(error).toBeInstanceOf(Error);
  // As Node prints an error that nothing catches.
  expect(inspect(error)).not.toContain('hunter2');
});

test('the host that pg really connects to counts, not the one before it', () => {
  const url = 'postgres://u:p@localhost/clinic?host=db.example.com';
  expect(isLocalDatabase(url)).toBe(false);
  expect(connectionStringFor(url)).toBe(`${url}&sslmode=verify-full`);
});

test('other settings in the address are kept', () => {
  const url = connectionStringFor(`${REMOTE}?channel_binding=require&sslmode=require`);
  expect(url).toBe(`${REMOTE}?channel_binding=require&sslmode=verify-full`);
});

test.each([
  'postgres://u:p@localhost:5432/clinic',
  'postgres://u:p@127.0.0.1:5432/clinic',
  'postgres://u:p@[::1]:5432/clinic',
  `${REMOTE}?sslmode=disable`,
])('%s is left as it is', (url) => {
  expect(connectionStringFor(url)).toBe(url);
});
