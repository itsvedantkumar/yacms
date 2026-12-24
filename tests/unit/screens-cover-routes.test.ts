import { expect, test } from 'vitest';
import { ROUTES } from '@/app/(app)/nav';
import { DEMO_SCREENS, OTHER_ROUTES, SCREENS, SETUP_SCREENS } from '../e2e/screens';

test('every page has a screen that the browser tests go over', () => {
  const screens = [...SCREENS, ...SETUP_SCREENS, ...DEMO_SCREENS];
  const shown = new Set<string>(screens.map(({ route }) => route));
  const pages = [...Object.keys(ROUTES), ...OTHER_ROUTES];
  expect(pages.filter((page) => !shown.has(page))).toEqual([]);
});
