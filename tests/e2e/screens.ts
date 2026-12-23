import type { Page } from '@playwright/test';
import type { Role } from '../../src/auth/permissions';
import { istDate } from '../../src/domain/dates';

/** Every screen, for the accessibility check and the pictures. */
export type Screen = {
  name: string;
  /** `null` is signed out. */
  role: Role | null;
  /** Its address, or how to find one that exists, whatever the database holds. */
  path: string | ((page: Page) => Promise<string>);
};

const inDays = (days: number) => istDate(new Date(Date.now() + days * 86_400_000));

/** The content comes after the frame of the page. */
async function openPath(page: Page, path: string) {
  await page.goto(path);
  await page.locator('h1, article').first().waitFor();
}

/** The first link that looks like this on the first of these screens that has one. */
async function linkOn(page: Page, pattern: RegExp, ...paths: string[]): Promise<string> {
  for (const path of paths) {
    await openPath(page, path);
    // Not by role, which leaves out a list that is still closed.
    const links = page.locator('main a[href]');
    const addresses = await links.evaluateAll((all) =>
      all.map((link) => link.getAttribute('href')!)
    );
    const found = addresses.find((address) => pattern.test(address));
    if (found) return found;
  }
  throw new Error(`No link like ${pattern} on ${paths.join(' or ')}`);
}

const BILL = /^\/bills\/\d+/;
const patient = (page: Page) => linkOn(page, /^\/patients\/\d+$/, '/patients');
const stay = (page: Page) => linkOn(page, /^\/ipd\/\d+$/, '/ipd');
const withoutQuery = (address: string) => address.split('?')[0]!;
const dueBill = async (page: Page) => withoutQuery(await linkOn(page, BILL, '/dues'));
/** Today can still be empty; the seeds have a visit on one of these days. */
const opdDays = ['/opd', `/opd?date=${inDays(20)}`];

export const SCREENS: Screen[] = [
  { name: 'login', role: null, path: '/login' },
  { name: 'receipt-unknown', role: null, path: '/r/made-up' },

  { name: 'home-desk', role: 'front_desk', path: '/' },
  { name: 'home-pharmacy', role: 'pharmacy', path: '/' },
  { name: 'home-lab', role: 'lab', path: '/' },
  { name: 'home-owner', role: 'owner', path: '/' },
  { name: 'change-password', role: 'lab', path: '/change-password' },
  { name: 'not-allowed', role: 'lab', path: '/settings/staff' },
  { name: 'not-found', role: 'lab', path: '/nothing-here' },

  { name: 'patients', role: 'front_desk', path: '/patients' },
  { name: 'patients-none', role: 'front_desk', path: '/patients?q=qqqqqq' },
  { name: 'patient-new', role: 'front_desk', path: '/patients/new' },
  { name: 'patient', role: 'front_desk', path: patient },
  {
    name: 'patient-edit',
    role: 'front_desk',
    path: async (page) => `${await patient(page)}/edit`,
  },
  {
    name: 'statement',
    role: 'front_desk',
    path: async (page) => (await patient(page)).replace('patients', 'statement'),
  },

  { name: 'opd', role: 'front_desk', path: '/opd' },
  { name: 'opd-other-day', role: 'front_desk', path: `/opd?date=${inDays(20)}` },
  { name: 'opd-new', role: 'front_desk', path: '/opd/new' },
  {
    name: 'opd-move',
    role: 'front_desk',
    path: (page) => linkOn(page, /^\/opd\/\d+\/move/, ...opdDays),
  },
  {
    name: 'opd-sitting-print',
    role: 'front_desk',
    path: (page) => linkOn(page, /^\/opd\/sittings\/\d+\/print/, ...opdDays),
  },
  { name: 'opd-bill-new', role: 'front_desk', path: '/opd/bill/new' },

  { name: 'ipd', role: 'front_desk', path: '/ipd' },
  { name: 'ipd-pharmacy', role: 'pharmacy', path: '/ipd' },
  { name: 'ipd-new', role: 'front_desk', path: '/ipd/new' },
  { name: 'stay', role: 'front_desk', path: stay },
  {
    name: 'stay-interim',
    role: 'front_desk',
    path: async (page) => `${await stay(page)}/interim`,
  },
  {
    name: 'stay-discharge',
    role: 'front_desk',
    path: async (page) => `${await stay(page)}/discharge`,
  },

  { name: 'dues', role: 'front_desk', path: '/dues' },
  { name: 'bill', role: 'front_desk', path: dueBill },
  { name: 'bill-owner', role: 'owner', path: dueBill },
  {
    name: 'bill-pharmacy',
    role: 'pharmacy',
    path: (page) => linkOn(page, BILL, '/pharmacy/bills'),
  },
  {
    name: 'bill-print',
    role: 'front_desk',
    path: async (page) => `${await dueBill(page)}/print`,
  },
  {
    name: 'payment-print',
    role: 'front_desk',
    path: (page) =>
      linkOn(
        page,
        /^\/payments\/\d+\/print/,
        '/reports/day-end',
        `/reports/day-end?date=${inDays(-1)}`
      ),
  },

  { name: 'pharmacy', role: 'pharmacy', path: '/pharmacy' },
  { name: 'sale-new', role: 'pharmacy', path: '/pharmacy/sale/new' },
  { name: 'stock-in', role: 'pharmacy', path: '/pharmacy/stock-in' },
  { name: 'pharmacy-bills', role: 'pharmacy', path: '/pharmacy/bills' },
  { name: 'medicines', role: 'pharmacy', path: '/pharmacy/medicines' },
  {
    name: 'medicine',
    role: 'pharmacy',
    path: (page) => linkOn(page, /^\/pharmacy\/medicines\/\d+$/, '/pharmacy/medicines'),
  },
  { name: 'h1-register', role: 'pharmacy', path: '/pharmacy/h1-register' },

  { name: 'lab', role: 'lab', path: '/lab' },
  { name: 'lab-bill-new', role: 'lab', path: '/lab/bill/new' },
  { name: 'lab-bills', role: 'lab', path: '/lab/bills' },

  { name: 'reports', role: 'owner', path: '/reports' },
  { name: 'day-end', role: 'owner', path: '/reports/day-end' },
  { name: 'day-end-none', role: 'owner', path: '/reports/day-end?date=2026-01-15' },
  { name: 'day-end-own', role: 'front_desk', path: '/reports/day-end' },
  { name: 'doctors-report', role: 'owner', path: '/reports/doctors' },
  { name: 'audit', role: 'owner', path: '/reports/audit' },

  { name: 'settings-clinic', role: 'owner', path: '/settings/clinic' },
  { name: 'settings-doctors', role: 'owner', path: '/settings/doctors' },
  {
    name: 'settings-doctor',
    role: 'owner',
    path: (page) => linkOn(page, /^\/settings\/doctors\/\d+$/, '/settings/doctors'),
  },
  { name: 'settings-services', role: 'owner', path: '/settings/services' },
  { name: 'settings-staff', role: 'owner', path: '/settings/staff' },
];

export async function openScreen(page: Page, { path }: Screen): Promise<void> {
  await openPath(page, typeof path === 'string' ? path : await path(page));
}
