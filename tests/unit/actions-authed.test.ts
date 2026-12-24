import { expect, test, vi } from 'vitest';

vi.mock('@/db/client', () => ({ getDb: vi.fn() }));

/** The only actions anyone may call without being signed in. */
const PUBLIC = ['login', 'setUp', 'demoSignIn'];

const sources = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const modules = import.meta.glob<Record<string, unknown>>('/src/**/actions.ts');

test('server actions live only in files called actions.ts', () => {
  const elsewhere = Object.entries(sources)
    .filter(([, source]) => /^\s*['"]use server['"]/m.test(source))
    .map(([file]) => file)
    .filter((file) => !file.endsWith('/actions.ts'));
  expect(elsewhere).toEqual([]);
});

test.each(Object.keys(modules))('every action in %s checks the login', async (file) => {
  const actions = Object.entries(await modules[file]!());
  expect(actions.length).toBeGreaterThan(0);
  const open = actions
    .filter(([, action]) => (action as { __authed?: true }).__authed !== true)
    .map(([name]) => name);
  expect(open.filter((name) => !PUBLIC.includes(name))).toEqual([]);
});
