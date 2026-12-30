import { type Actor, can, type Permission } from '@/auth/permissions';
import type { IconName } from '@/components/icon';

/**
 * Every signed-in screen and what it takes to open it; `null` is any signed-in user,
 * or a check that depends on the record. The page itself does the checking, with
 * `requirePermission`; `tests/unit/pages-guarded.test.ts` compares it with this list.
 */
export const ROUTES = {
  '/': null,
  '/not-allowed': null,
  '/change-password': null,

  '/patients': 'patient.read',
  '/patients/new': 'patient.create',
  '/patients/[id]': 'patient.read',
  '/patients/[id]/edit': 'patient.update',
  '/opd': 'appointment.manage',
  '/opd/new': 'appointment.manage',
  '/opd/bill/new': 'bill.create.opd',
  '/opd/[id]/move': 'appointment.manage',
  '/opd/sittings/[id]/print': 'appointment.manage',
  '/ipd': 'admission.list',
  '/ipd/new': 'admission.manage',
  '/ipd/[id]': 'admission.manage',
  '/ipd/[id]/interim': 'admission.manage',
  '/ipd/[id]/discharge': 'bill.create.ipd',
  '/ipd/[id]/summary': 'summary.read',
  '/dues': 'dues.read',
  '/statement/[patientId]': 'statement.read',

  '/pharmacy': 'stock.manage',
  '/pharmacy/sale/new': 'bill.create.pharmacy',
  '/pharmacy/stock-in': 'stock.manage',
  '/pharmacy/bills': 'bill.read.pharmacy',
  '/pharmacy/medicines': 'stock.manage',
  '/pharmacy/medicines/[id]': 'stock.manage',
  '/pharmacy/deliveries/[id]': 'stock.manage',
  '/pharmacy/h1-register': 'report.h1',

  '/lab': 'lab.status',
  '/lab/bill/new': 'bill.create.lab',
  '/lab/bills': 'bill.read.lab',

  '/bills/[id]': null,
  '/bills/[id]/print': null,
  '/payments/[id]/print': null,

  '/reports': 'report.all',
  '/reports/day-end': 'report.own',
  '/reports/doctors': 'report.all',
  '/reports/audit': 'audit.read',

  '/settings/clinic': 'settings.manage',
  '/settings/doctors': 'settings.manage',
  '/settings/doctors/[id]': 'settings.manage',
  '/settings/services': 'settings.manage',
  '/settings/staff': 'user.manage',
  '/settings/assistants': 'user.manage',
} as const satisfies Record<string, Permission | null>;

type Href = keyof typeof ROUTES;
export type MenuItem = { href: Href; label: string; icon: IconName };
export type HeaderActions = {
  /** The patient search. */
  search: boolean;
  /** "Register", for a new patient. */
  register: boolean;
  /** What this desk does all day. */
  primary: { href: Href; label: string } | null;
};

/** One entry for each line; of several addresses, the first that the user may open. */
const MENU: MenuItem[][] = [
  [{ href: '/', label: 'Home', icon: 'home' }],
  [{ href: '/patients', label: 'Patients', icon: 'patients' }],
  [{ href: '/opd', label: 'OPD', icon: 'opd' }],
  [{ href: '/ipd', label: 'IPD', icon: 'ipd' }],
  [
    { href: '/pharmacy', label: 'Pharmacy', icon: 'pharmacy' },
    { href: '/pharmacy/bills', label: 'Pharmacy', icon: 'pharmacy' },
  ],
  [
    { href: '/lab', label: 'Lab', icon: 'lab' },
    { href: '/lab/bills', label: 'Lab', icon: 'lab' },
  ],
  [{ href: '/dues', label: 'Pending payments', icon: 'dues' }],
  [
    { href: '/reports', label: 'Reports', icon: 'reports' },
    { href: '/reports/day-end', label: 'My collection', icon: 'reports' },
  ],
  [{ href: '/settings/clinic', label: 'Settings', icon: 'settings' }],
];

const PRIMARY: { href: Href; label: string }[] = [
  { href: '/opd/new', label: 'New visit' },
  { href: '/pharmacy/sale/new', label: 'New sale' },
  { href: '/lab/bill/new', label: 'New lab bill' },
  // For the pharmacy where only the owner makes bills.
  { href: '/pharmacy/stock-in', label: 'Add stock' },
];

export function menuItems(actor: Actor): MenuItem[] {
  return MENU.flatMap((entry) => entry.find(({ href }) => mayOpen(actor, href)) ?? []);
}

/** The buttons at the right of the header, the same on every screen. */
export function headerActions(actor: Actor): HeaderActions {
  return {
    search: mayOpen(actor, '/patients'),
    register: mayOpen(actor, '/patients/new'),
    primary: PRIMARY.find(({ href }) => mayOpen(actor, href)) ?? null,
  };
}

function mayOpen(actor: Actor, href: Href): boolean {
  const permission = ROUTES[href];
  return permission === null || can(actor, permission);
}
