import { expect, test } from 'vitest';
import { ROUTES } from '@/app/(app)/nav';
import { OTHER_ROUTES, SCREENS } from '../e2e/screens';

test('every page has a screen that the browser tests go over', () => {
  const shown = new Set<string>(SCREENS.map(({ route }) => route));
  const pages = [...Object.keys(ROUTES), ...OTHER_ROUTES];
  expect(pages.filter((page) => !shown.has(page))).toEqual([]);
});
