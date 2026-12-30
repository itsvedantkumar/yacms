/** What `scripts/seed-e2e.ts` puts in the database and the specs rely on. */

export const USERS = {
  // As in the public demo, whose sign-in without a password must not work here.
  owner: { username: 'owner', password: 'e2e-password-boss', name: 'Omkar Example' },
  front_desk: {
    username: 'front1',
    password: 'e2e-password-desk',
    name: 'Meera Example',
  },
  pharmacy: { username: 'pharm1', password: 'e2e-password-meds', name: 'Farah Example' },
  lab: { username: 'lab1', password: 'e2e-password-tests', name: 'Lalit Example' },
  /** Signs for the doctor of the same name. */
  doctor: { username: 'doctor', password: 'e2e-password-signs', name: 'Dr Test One' },
} as const;

/** The Playwright projects. Each has its own bills, because the specs change them. */
export const PROJECTS = ['chromium', 'webkit'] as const;
export type Project = (typeof PROJECTS)[number];

/** Of the server where only the owner makes bills, for `locked.spec.ts`. */
export const LOCKED_BILLS_FILE = '.data/e2e-locked-bills.json';

/** Of the server that starts without a login, for `setup.spec.ts`. */
export const SETUP_CODE = 'e2e-setup-code-1';

/** Of the server that is a public demo, for `demo-public.spec.ts`. Nobody types these. */
export const DEMO_PASSWORDS = {
  DEMO_PW_OWNER: 'e2e-demo-password-1',
  DEMO_PW_FRONTDESK: 'e2e-demo-password-2',
  DEMO_PW_PHARMACY: 'e2e-demo-password-3',
  DEMO_PW_LAB: 'e2e-demo-password-4',
  DEMO_PW_DOCTOR: 'e2e-demo-password-5',
};

/** As long as a real one, or it would be refused before anyone looks for it. */
export const EXPIRED_TOKEN = 'e2e-expired-link'.padEnd(43, '0');

/** A delivery of Ibuprofen 400 from Example Distributors, with a photo of its bill. */
export const SEEDED_DELIVERY = '5eeded00-0000-4000-8000-000000000001';

/** Ids of the seeded bills, written by the seed for the specs to read. */
export type SeededBills = {
  /** OPD, Rs 1,000, nothing paid, with a phone number. Two, each changed by one test. */
  unpaid: number;
  forged: number;
  /** OPD, Rs 1,000, Rs 400 paid in cash. */
  partPaid: number;
  /** Pharmacy, paid by UPI. */
  paid: number;
  /** OPD, Rs 500 paid in cash, for the owner to cancel. */
  toCancel: number;
  cancelled: number;
  /** Lab bill of an admitted patient. */
  onIpdAccount: number;
  /** IPD final bill of Rs 3,000 with Rs 5,000 of deposits. */
  refundDue: number;
  /** The deposit of the admitted patient. */
  depositPayment: number;
  /**
   * An admission of "Round Sample <browser>", since three days ago, with the charges of
   * yesterday: room, nursing at Rs 400 (Rs 500 today) and a doctor visit.
   */
  roundStay: number;
  /** The admission of "Long Stay Sample <browser>", with 25 charges over five days. */
  longStay: number;
  /** The stays of `Summary Sample <browser>`, with a draft, and `Signed Sample <browser>`. */
  draftStay: number;
  signedStay: number;
};
export const SEEDED_BILLS_FILE = '.data/e2e-bills.json';
