import { expect, test } from 'vitest';
import { DEMO_SCREENS, SCREENS, SETUP_SCREENS } from '../e2e/screens';

/** Pages without a screen, each with the reason. */
const EXCEPTIONS: Record<string, string> = {
  '/choose-password':
    'opens only with a temporary password; `auth.spec.ts` makes such a login and checks it',
};

/** The address of a page file; a folder in round brackets is not part of it. */
const routeOf = (file: string) =>
  file.replace(/^\/src\/app|\/\([^/]+\)|\/page\.tsx$/g, '') || '/';
const pages = Object.keys(import.meta.glob('/src/app/**/page.tsx')).map(routeOf);

test('every page has a screen that the browser tests go over', () => {
  expect(pages).toEqual(expect.arrayContaining(['/', '/login', '/r/[token]', '/opd']));
  // `setup.spec.ts` and `demo-public.spec.ts` open the pages of the last two lists.
  const screens = [...SCREENS, ...SETUP_SCREENS, ...DEMO_SCREENS];
  const shown = new Set<string>(screens.map(({ route }) => route));
  const missing = pages.filter((page) => !shown.has(page));
  expect(missing.sort()).toEqual(Object.keys(EXCEPTIONS).sort());
});
