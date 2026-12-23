import { type Actor, can, type Permission } from '@/auth/permissions';

/**
 * Every signed-in screen and what it takes to open it; `null` is any signed-in user,
 * or a check that depends on the record. The page itself does the checking, with
 * `requirePermission`; `tests/unit/pages-guarded.test.ts` compares it with this list.
 */
export const ROUTES = {
  '/': null,
  '/not-allowed': null,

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
  '/dues': 'dues.read',
  '/statement/[patientId]': 'statement.read',

  '/pharmacy': 'stock.manage',
  '/pharmacy/sale/new': 'bill.create.pharmacy',
  '/pharmacy/stock-in': 'stock.manage',
  '/pharmacy/bills': 'bill.read.pharmacy',
  '/pharmacy/medicines': 'stock.manage',
  '/pharmacy/medicines/[id]': 'stock.manage',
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
} as const satisfies Record<string, Permission | null>;

type Href = keyof typeof ROUTES;
export type Job = { href: Href; title: string; text: string };

/** The big buttons on the home screen; the first is the main one. */
const JOBS: Record<Actor['role'], Job[]> = {
  front_desk: [
    {
      href: '/opd/new',
      title: 'New OPD visit',
      text: 'Book a doctor and collect the fee',
    },
    { href: '/patients/new', title: 'Register patient', text: 'Add someone new' },
    { href: '/opd', title: "Today's OPD", text: 'Tokens, sittings and unpaid fees' },
    { href: '/ipd/new', title: 'Admit patient', text: 'Start an IPD stay' },
    { href: '/ipd', title: 'Admitted patients', text: 'Charges, deposits and discharge' },
    { href: '/dues', title: 'Take payment', text: 'Collect the balance of a bill' },
  ],
  pharmacy: [
    {
      href: '/pharmacy/sale/new',
      title: 'New sale',
      text: 'Sell medicines, make the bill',
    },
    {
      href: '/pharmacy/stock-in',
      title: 'Stock in',
      text: 'Enter a delivery from a supplier',
    },
    { href: '/pharmacy/medicines', title: 'Medicines', text: 'Stock on hand and prices' },
    { href: '/pharmacy', title: 'Stock alerts', text: 'Running low or expiring soon' },
    { href: '/pharmacy/bills', title: 'Pharmacy bills', text: 'Find, print or share' },
    { href: '/pharmacy/h1-register', title: 'H1 register', text: 'Schedule H1 sales' },
  ],
  lab: [
    {
      href: '/lab/bill/new',
      title: 'New lab bill',
      text: 'Choose the tests and collect',
    },
    { href: '/lab', title: 'Samples and reports', text: 'What is waiting now' },
    { href: '/lab/bills', title: 'Lab bills', text: 'Find, print or share' },
  ],
  owner: [
    {
      href: '/reports/day-end',
      title: 'Day-end collection',
      text: 'Money taken by staff',
    },
    { href: '/reports/doctors', title: 'Doctor collection', text: 'With each share' },
    { href: '/dues', title: 'Pending payments', text: 'Bills with a balance' },
    { href: '/opd', title: "Today's OPD", text: 'Tokens and sittings' },
    { href: '/ipd', title: 'Admitted patients', text: 'Charges and deposits' },
    { href: '/pharmacy', title: 'Pharmacy', text: 'Sales and stock' },
    { href: '/lab', title: 'Lab', text: 'Samples and reports' },
    { href: '/settings/doctors', title: 'Doctors', text: 'Fees, shares and sittings' },
    {
      href: '/settings/staff',
      title: 'Staff logins',
      text: 'Add staff, reset passwords',
    },
  ],
};

export function homeJobs({ role }: Actor): Job[] {
  return JOBS[role];
}

/** The links under the user's name, above "Sign out". */
export function menuLinks(actor: Actor): { href: string; label: string }[] {
  const links: { href: Href; label: string }[] = [
    { href: '/reports', label: 'Reports' },
    { href: '/settings/clinic', label: 'Settings' },
    { href: '/reports/day-end', label: 'My collection' },
  ];
  const allowed = links.filter(({ href }) => {
    const permission = ROUTES[href];
    return permission === null || can(actor, permission);
  });
  return [...allowed, { href: '/change-password', label: 'Change password' }];
}
