import { expect, type Page } from '@playwright/test';
import type { ROUTES } from '../../src/app/(app)/nav';
import type { Role } from '../../src/auth/permissions';
import { istDate } from '../../src/domain/dates';
import { SEEDED_DELIVERY } from './seed-data';

/** Every screen, for the checks that go over all of them and for the pictures. */
export type Screen = {
  name: string;
  /** `null` is signed out. */
  role: Role | null;
  /** Its address, or how to find one that exists, whatever the database holds. */
  path: string | ((page: Page) => Promise<string>);
  /** The page this shows. Those in `ROUTES` have the menu and the header. */
  route: keyof typeof ROUTES | (typeof OTHER_ROUTES)[number];
};

/**
 * Pages outside the menu; the last is any address that does not exist. `/choose-password`
 * opens only with a temporary password: `auth.spec.ts` makes such a login and checks it.
 */
export const OTHER_ROUTES = [
  '/login',
  '/setup',
  '/r/[token]',
  '/style-guide',
  '/welcome',
  '/nothing-here',
] as const;

const inDays = (days: number) => istDate(new Date(Date.now() + days * 86_400_000));

/**
 * The content comes after the frame of the page, whose title is "Loading…" until then.
 * For a test that reads or measures at once, and does not first expect something.
 */
export async function openPath(page: Page, path: string) {
  await page.goto(path);
  await page.locator('h1:not(:text-is("Loading…"))').first().waitFor();
}

/** Sends what the search at the top holds; Enter alone would open the only patient found. */
export async function enterSearch(page: Page, text: string) {
  const box = page.getByRole('combobox', { name: 'Find a patient' });
  await box.fill(text);
  await expect(box).toHaveAttribute('aria-expanded', 'true');
  await box.press('Escape');
  await box.press('Enter');
  await page.waitForURL(/\/patients\?s=[\w-]+$/);
  await expect(page.getByText(`“${text}”`).first()).toBeVisible();
}

/** The Patients screen with all that match, and its address, which only this login can open. */
export async function searchFor(page: Page, text: string): Promise<string> {
  await openPath(page, '/patients');
  await enterSearch(page, text);
  const { pathname, search } = new URL(page.url());
  return pathname + search;
}

async function linksOn(page: Page, pattern: RegExp, path: string): Promise<string[]> {
  await openPath(page, path);
  // Not by role, which leaves out a list that is still closed.
  const links = page.locator('a[href]');
  const addresses = await links.evaluateAll((all) =>
    all.map((link) => link.getAttribute('href')!)
  );
  return addresses.filter((address) => pattern.test(address));
}

/** The first link that looks like this on the first of these screens that has one. */
async function linkOn(page: Page, pattern: RegExp, ...paths: string[]): Promise<string> {
  for (const path of paths) {
    const [found] = await linksOn(page, pattern, path);
    if (found) return found;
  }
  throw new Error(`No link like ${pattern} on ${paths.join(' or ')}`);
}

const BILL = /^\/bills\/\d+/;
const patient = (page: Page) => linkOn(page, /^\/patients\/\d+$/, '/patients');
const stay = (page: Page) => linkOn(page, /^\/ipd\/\d+$/, '/ipd');
const withoutQuery = (address: string) => address.split('?')[0]!;
const duePane = (page: Page) => linkOn(page, /^\/dues\?bill=\d+/, '/dues');
const dueBill = async (page: Page) =>
  withoutQuery(await linkOn(page, BILL, await duePane(page)));
/** The seeds have a visit on this day, with their second doctor. */
const opdDay = `/opd?date=${inDays(20)}&doctor=2`;
const visit = (page: Page) => linkOn(page, /^\/opd\?.*visit=\d+/, opdDay);
/**
 * On the home of the doctor. First what has waited longest for a signature, last what was
 * signed first: the seeds', whatever other tests write and sign meanwhile.
 */
const SUMMARY = /^\/ipd\/\d+\/summary$/;
const signedSummary = async (page: Page) => (await linksOn(page, SUMMARY, '/')).at(-1)!;

export const SCREENS: Screen[] = [
  { name: 'login', route: '/login', role: null, path: '/login' },
  { name: 'receipt-unknown', route: '/r/[token]', role: null, path: '/r/made-up' },
  { name: 'style-guide', route: '/style-guide', role: null, path: '/style-guide' },

  { name: 'home-desk', route: '/', role: 'front_desk', path: '/' },
  { name: 'home-desk-unpaid', route: '/', role: 'front_desk', path: '/?unpaid=1' },
  { name: 'home-pharmacy', route: '/', role: 'pharmacy', path: '/' },
  { name: 'home-lab', route: '/', role: 'lab', path: '/' },
  { name: 'home-owner', route: '/', role: 'owner', path: '/' },
  { name: 'home-doctor', route: '/', role: 'doctor', path: '/' },
  {
    name: 'change-password',
    route: '/change-password',
    role: 'lab',
    path: '/change-password',
  },
  { name: 'not-allowed', route: '/not-allowed', role: 'lab', path: '/settings/staff' },
  { name: 'not-found', route: '/nothing-here', role: 'lab', path: '/nothing-here' },
  { name: 'bill-unknown', route: '/bills/[id]', role: 'lab', path: '/bills/2147483647' },

  { name: 'patients', route: '/patients', role: 'front_desk', path: '/patients' },
  {
    name: 'patients-none',
    route: '/patients',
    role: 'front_desk',
    path: (page) => searchFor(page, 'qqqqqq'),
  },
  {
    name: 'patient-new',
    route: '/patients/new',
    role: 'front_desk',
    path: '/patients/new',
  },
  {
    name: 'patient',
    route: '/patients/[id]',
    role: 'front_desk',
    // With a prescription.
    path: async (page) =>
      linkOn(page, /^\/patients\/\d+$/, await searchFor(page, 'Asha Example')),
  },
  {
    name: 'patient-edit',
    route: '/patients/[id]/edit',
    role: 'front_desk',
    path: async (page) => `${await patient(page)}/edit`,
  },
  {
    name: 'statement',
    route: '/statement/[patientId]',
    role: 'front_desk',
    path: async (page) => (await patient(page)).replace('patients', 'statement'),
  },

  { name: 'opd', route: '/opd', role: 'front_desk', path: '/opd' },
  {
    name: 'opd-other-day',
    route: '/opd',
    role: 'front_desk',
    path: opdDay,
  },
  { name: 'opd-visit', route: '/opd', role: 'front_desk', path: visit },
  { name: 'opd-new', route: '/opd/new', role: 'front_desk', path: '/opd/new' },
  {
    name: 'opd-move',
    route: '/opd/[id]/move',
    role: 'front_desk',
    path: async (page) => linkOn(page, /^\/opd\/\d+\/move/, await visit(page)),
  },
  {
    name: 'opd-sitting-print',
    route: '/opd/sittings/[id]/print',
    role: 'front_desk',
    path: (page) => linkOn(page, /^\/opd\/sittings\/\d+\/print/, opdDay),
  },
  {
    name: 'opd-bill-new',
    route: '/opd/bill/new',
    role: 'front_desk',
    path: '/opd/bill/new',
  },

  { name: 'ipd', route: '/ipd', role: 'front_desk', path: '/ipd' },
  { name: 'ipd-pharmacy', route: '/ipd', role: 'pharmacy', path: '/ipd' },
  { name: 'ipd-new', route: '/ipd/new', role: 'front_desk', path: '/ipd/new' },
  { name: 'stay', route: '/ipd/[id]', role: 'front_desk', path: stay },
  {
    name: 'stay-interim',
    route: '/ipd/[id]/interim',
    role: 'front_desk',
    path: async (page) => `${await stay(page)}/interim`,
  },
  {
    name: 'stay-discharge',
    route: '/ipd/[id]/discharge',
    role: 'front_desk',
    path: async (page) => `${await stay(page)}/discharge`,
  },
  {
    name: 'summary-draft',
    route: '/ipd/[id]/summary',
    role: 'doctor',
    path: (page) => linkOn(page, SUMMARY, '/'),
  },
  {
    name: 'summary-signed',
    route: '/ipd/[id]/summary',
    role: 'doctor',
    path: signedSummary,
  },

  { name: 'dues', route: '/dues', role: 'front_desk', path: '/dues' },
  { name: 'dues-bill', route: '/dues', role: 'front_desk', path: duePane },
  { name: 'bill', route: '/bills/[id]', role: 'front_desk', path: dueBill },
  { name: 'bill-owner', route: '/bills/[id]', role: 'owner', path: dueBill },
  {
    name: 'bill-pharmacy',
    route: '/bills/[id]',
    role: 'pharmacy',
    path: (page) => linkOn(page, BILL, '/pharmacy/bills'),
  },
  {
    name: 'bill-print',
    route: '/bills/[id]/print',
    role: 'front_desk',
    path: async (page) => `${await dueBill(page)}/print`,
  },
  {
    name: 'payment-print',
    route: '/payments/[id]/print',
    role: 'front_desk',
    path: (page) =>
      linkOn(
        page,
        /^\/payments\/\d+\/print/,
        '/reports/day-end',
        `/reports/day-end?date=${inDays(-1)}`
      ),
  },

  { name: 'pharmacy', route: '/pharmacy', role: 'pharmacy', path: '/pharmacy' },
  {
    name: 'sale-new',
    route: '/pharmacy/sale/new',
    role: 'pharmacy',
    path: '/pharmacy/sale/new',
  },
  {
    name: 'stock-in',
    route: '/pharmacy/stock-in',
    role: 'pharmacy',
    path: '/pharmacy/stock-in',
  },
  {
    name: 'pharmacy-bills',
    route: '/pharmacy/bills',
    role: 'pharmacy',
    path: '/pharmacy/bills',
  },
  {
    name: 'medicines',
    route: '/pharmacy/medicines',
    role: 'pharmacy',
    path: '/pharmacy/medicines',
  },
  {
    name: 'medicine',
    route: '/pharmacy/medicines/[id]',
    role: 'pharmacy',
    path: (page) => linkOn(page, /^\/pharmacy\/medicines\/\d+$/, '/pharmacy/medicines'),
  },
  {
    name: 'delivery',
    route: '/pharmacy/deliveries/[id]',
    role: 'pharmacy',
    path: `/pharmacy/deliveries/${SEEDED_DELIVERY}`,
  },
  {
    name: 'h1-register',
    route: '/pharmacy/h1-register',
    role: 'pharmacy',
    path: '/pharmacy/h1-register',
  },

  { name: 'lab', route: '/lab', role: 'lab', path: '/lab' },
  { name: 'lab-bill-new', route: '/lab/bill/new', role: 'lab', path: '/lab/bill/new' },
  { name: 'lab-bills', route: '/lab/bills', role: 'lab', path: '/lab/bills' },

  { name: 'reports', route: '/reports', role: 'owner', path: '/reports' },
  { name: 'day-end', route: '/reports/day-end', role: 'owner', path: '/reports/day-end' },
  {
    name: 'day-end-none',
    route: '/reports/day-end',
    role: 'owner',
    path: '/reports/day-end?date=2026-01-15',
  },
  {
    name: 'day-end-own',
    route: '/reports/day-end',
    role: 'front_desk',
    path: '/reports/day-end',
  },
  {
    name: 'doctors-report',
    route: '/reports/doctors',
    role: 'owner',
    path: '/reports/doctors',
  },
  { name: 'audit', route: '/reports/audit', role: 'owner', path: '/reports/audit' },

  {
    name: 'settings-clinic',
    route: '/settings/clinic',
    role: 'owner',
    path: '/settings/clinic',
  },
  {
    name: 'settings-doctors',
    route: '/settings/doctors',
    role: 'owner',
    path: '/settings/doctors',
  },
  {
    name: 'settings-doctor',
    route: '/settings/doctors/[id]',
    role: 'owner',
    path: (page) => linkOn(page, /^\/settings\/doctors\/\d+$/, '/settings/doctors'),
  },
  {
    name: 'settings-services',
    route: '/settings/services',
    role: 'owner',
    path: '/settings/services',
  },
  {
    name: 'settings-payout-heads',
    route: '/settings/payout-heads',
    role: 'owner',
    path: '/settings/payout-heads',
  },
  {
    name: 'settings-staff',
    route: '/settings/staff',
    role: 'owner',
    path: '/settings/staff',
  },
  {
    name: 'settings-assistants',
    route: '/settings/assistants',
    role: 'owner',
    path: '/settings/assistants',
  },
];

/** Those of a clinic that is being set up, which only `setup.spec.ts` can open. */
export const SETUP_SCREENS: Screen[] = [
  { name: 'setup', route: '/setup', role: null, path: '/setup' },
  { name: 'home-empty', route: '/', role: 'owner', path: '/' },
  { name: 'opd-empty', route: '/opd', role: 'owner', path: '/opd' },
  { name: 'patients-empty', route: '/patients', role: 'owner', path: '/patients' },
  {
    name: 'settings-new',
    route: '/settings/clinic',
    role: 'owner',
    path: '/settings/clinic',
  },
];

/** Those of the public demo, which only `demo-public.spec.ts` can open. */
export const DEMO_SCREENS: Screen[] = [
  { name: 'welcome', route: '/welcome', role: null, path: '/welcome' },
  { name: 'login-demo', route: '/login', role: null, path: '/login' },
];

export async function openScreen(page: Page, { path }: Screen): Promise<void> {
  await openPath(page, typeof path === 'string' ? path : await path(page));
}
