import { redirect } from 'next/navigation';
import { beforeEach, expect, test, vi } from 'vitest';
import { ROUTES } from '@/app/(app)/nav';
import { can, type Role } from '@/auth/permissions';

const requireUser = vi.hoisted(() => vi.fn());
vi.mock('@/auth/session', () => ({ requireUser }));
// A page that gets this far has let someone in.
const getDb = vi.hoisted(() => vi.fn());
vi.mock('@/db/client', () => ({ getDb }));

type Page = (props: {
  params: Promise<object>;
  searchParams: Promise<object>;
}) => unknown;

// Brackets in a folder name are a pattern to glob, so "(app)" is picked out here.
const pages = Object.fromEntries(
  Object.entries(import.meta.glob<{ default: Page }>('/src/app/**/page.tsx')).filter(
    ([file]) => file.startsWith('/src/app/(app)/')
  )
);
const routeOf = (file: string) =>
  file.replace('/src/app/(app)', '').replace(/\/page\.tsx$/, '') || '/';

const ROLES: Role[] = ['owner', 'front_desk', 'pharmacy', 'lab'];

beforeEach(() => {
  requireUser.mockReset();
  getDb.mockReset().mockRejectedValue(new Error('reached the database'));
});

/** Where the page sends this visitor, or null when it lets them in. */
async function redirectOf(file: string): Promise<string | null> {
  const { default: page } = await pages[file]!();
  const params = Promise.resolve({ id: '1', patientId: '1' });
  try {
    await page({ params, searchParams: Promise.resolve({}) });
  } catch (error) {
    const digest = String((error as { digest?: string }).digest);
    return digest.startsWith('NEXT_REDIRECT') ? digest.split(';')[2]! : null;
  }
  return null;
}

test.each(Object.keys(pages))('%s lets in only who may see it', async (file) => {
  const route = routeOf(file);
  expect(Object.keys(ROUTES)).toContain(route);

  requireUser.mockImplementation(async () => redirect('/login'));
  expect(await redirectOf(file)).toBe('/login');
  // With any option it could let in someone who has not replaced a temporary password.
  expect(requireUser.mock.calls.flat()).toEqual([]);

  const permission = ROUTES[route as keyof typeof ROUTES];
  if (permission === null) return;
  for (const role of ROLES) {
    const actor = { id: 1, role, name: 'Test' };
    requireUser.mockImplementation(async () => actor);
    const expected = can(actor, permission) ? null : '/not-allowed';
    expect([role, await redirectOf(file)]).toEqual([role, expected]);
  }
});
