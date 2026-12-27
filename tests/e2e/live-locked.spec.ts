import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { type Locator, type Request } from '@playwright/test';
import type { Role } from '../../src/auth/permissions';
import { expect } from './fixtures';
import { type Clinic, type Desk, PATIENCE, test as base } from './live-product-kit';
import {
  expectInAudit,
  factOf,
  isPublicDemo,
  nameOf,
  openPaper,
  WORDS,
} from './live-product-steps';

/*
 * The switch "Only the owner makes bills and takes payments", on a clinic that may be in
 * use. It is on for a minute or two, in which the staff really cannot make bills, so the
 * owner has to know: nothing starts without `LIVE_LOCK_OK=1`. No bill, payment, number or
 * other record is made. The audit log gets two lines for the switch, and the sign-ins.
 *
 * It is turned off again whatever happens, also after a failure or Ctrl-C. Only when this
 * computer dies in that time does it stay on: the owner can take the tick off by hand, and
 * the next run does it before anything else.
 */

const { LIVE_BASE_URL, LIVE_LOCK_OK } = process.env;
if (LIVE_LOCK_OK !== '1') {
  throw new Error(
    'live-locked stops the staff of the clinic from making bills for a few minutes. Tell them first, then start it with LIVE_LOCK_OK=1.'
  );
}

const REFUSED = 'Only the owner makes bills and takes payments here.';
const INCOMPLETE = 'Not saved yet. Check the form and save it again.';
/** There while this test may have left the switch on. */
const MARKER = `.data/live-locked-${new URL(LIVE_BASE_URL!).host.replace(/\W/g, '-')}`;

class BillingSwitch {
  private lockedAt = 0;

  constructor(private readonly clinic: Clinic) {}

  /** The tick, on a fresh page, once it can be used. */
  async open(boss: Desk): Promise<Locator> {
    await boss.page.goto('/settings/staff');
    const tick = boss.page.getByRole('checkbox', {
      name: /^Only the owner makes bills/,
    });
    await expect(tick).toBeEnabled({ timeout: PATIENCE });
    return tick;
  }

  async turnOn(boss: Desk): Promise<void> {
    await (await this.open(boss)).click();
    const dialog = boss.dialog('Stop staff from making bills?');
    mkdirSync('.data', { recursive: true });
    writeFileSync(MARKER, new Date().toISOString());
    this.lockedAt = Date.now();
    await dialog.getByRole('button', { name: 'Only the owner from now on' }).click();
    await expect(dialog).toBeHidden({ timeout: PATIENCE });
    await expect(await this.open(boss)).toBeChecked();
  }

  /** Nothing happens unless this test turned it on. */
  async turnOff(): Promise<void> {
    if (!existsSync(MARKER)) return;
    try {
      await expect(async () => {
        await this.tryTurnOff(await this.clinic.desk('owner'));
      }).toPass({ timeout: 60_000 });
    } catch {
      // That window may be broken or signed out.
      await this.turnOffInNewWindow();
    }
    rmSync(MARKER);
    if (this.lockedAt > 0) {
      const seconds = Math.round((Date.now() - this.lockedAt) / 1000);
      process.stdout.write(`The staff could make no bills for ${seconds} seconds.\n`);
    }
  }

  private async turnOffInNewWindow() {
    try {
      await expect(async () => {
        await this.tryTurnOff(await this.clinic.newSession('owner'));
      }).toPass({ timeout: 90_000 });
    } catch {
      throw new Error(
        `THE STAFF STILL CANNOT MAKE BILLS. Sign in as the owner at ${LIVE_BASE_URL}, open Settings, Staff, and take the tick off "Only the owner makes bills and takes payments".`
      );
    }
  }

  private async tryTurnOff(boss: Desk) {
    const tick = await this.open(boss);
    if (await tick.isChecked()) {
      await tick.click();
      const dialog = boss.dialog('Let staff make bills again?');
      await dialog.getByRole('button', { name: 'Let staff make bills' }).click();
      await expect(dialog).toBeHidden({ timeout: PATIENCE });
    }
    await expect(await this.open(boss)).not.toBeChecked();
  }
}

const test = base.extend<{ billing: BillingSwitch }>({
  billing: [
    async ({ clinic }, provide) => {
      const billing = new BillingSwitch(clinic);
      // Left on by a run that was killed.
      await billing.turnOff();
      await provide(billing);
      // Has time of its own, also after a failure, a timeout or Ctrl-C.
      await billing.turnOff();
    },
    { timeout: 5 * 60_000 },
  ],
});

// The patients of the clinic are on these screens.
test.use({ isPrivate: true, trace: 'off', screenshot: 'off', video: 'off' });
test.setTimeout(15 * 60_000);

/** The form of a new bill, where only `role` and the owner may make one. */
type BillForm = {
  role: Exclude<Role, 'owner' | 'doctor'>;
  path: string;
  title: string;
  /** How the numbers of its bills start. */
  numbers: string;
};
const FORMS: BillForm[] = [
  {
    role: 'front_desk',
    path: '/opd/bill/new',
    title: 'OPD bill without a visit',
    numbers: 'OPD/',
  },
  { role: 'pharmacy', path: '/pharmacy/sale/new', title: 'New sale', numbers: 'PH/' },
  { role: 'lab', path: '/lab/bill/new', title: 'New lab bill', numbers: 'LAB/' },
];

test('only the owner makes bills', async ({ clinic, billing }) => {
  const boss = await clinic.desk('owner');

  if (await isPublicDemo(boss)) {
    await clinic.job('a public demo refuses the switch', boss, async () => {
      await (await billing.open(boss)).click();
      const dialog = boss.dialog('Stop staff from making bills?');
      await dialog.getByRole('button', { name: 'Only the owner from now on' }).click();
      await expect(dialog.getByText(WORDS.switchedOff)).toBeVisible();
      await expect(await billing.open(boss)).not.toBeChecked();
    });
    process.stdout.write('A public demo refuses the switch: nothing more to look at.\n');
    return;
  }

  // Everything that can be done before is, to keep the time short.
  const emptyBills = new Map<string, Request>();
  const unpaid = new Map<string, string>();
  let stay: string | null = null;
  let hadSwitchOn = false;
  await clinic.job('sign everybody in and choose what to look at', boss, async () => {
    for (const { role, path, title, numbers } of FORMS) {
      await clinic.desk(role);
      await boss.open(path, title);
      // Without a patient the server refuses it, also when the switch is off.
      const sent = boss.page.waitForRequest((request) => request.method() === 'POST');
      await boss.button('Make bill').click();
      emptyBills.set(path, await sent);
      await expect(boss.main.locator('[aria-invalid="true"]').first()).toBeAttached();

      await boss.open('/dues', 'Pending payments');
      const due = boss.row(numbers).getByRole('link').first();
      if (await due.isVisible()) {
        const address = new URL((await due.getAttribute('href'))!, boss.page.url());
        unpaid.set(path, address.searchParams.get('bill')!);
      } else {
        process.stdout.write(`No ${numbers} bill is unpaid: none is looked at.\n`);
      }
    }
    const desk = await clinic.desk('front_desk');
    await desk.open('/ipd', WORDS.ipdTitle);
    const admitted = desk.page.getByRole('table', { name: WORDS.ipdTable });
    const first = admitted.locator('tbody').getByRole('link').first();
    if (await first.isVisible()) stay = await first.getAttribute('href');
    else process.stdout.write('Nobody is admitted: no stay is looked at.\n');
    hadSwitchOn = await (await billing.open(boss)).isChecked();
  });

  try {
    await clinic.job('the owner turns the switch on', boss, async () => {
      if (!hadSwitchOn) await billing.turnOn(boss);
      await expect(await billing.open(boss)).toBeChecked();
    });

    for (const { role, path } of FORMS) {
      const desk = await clinic.desk(role);
      await clinic.job(`${role}: makes no bill and takes no payment`, desk, async () => {
        // Its header has other buttons from now on, and the same ones on every screen.
        await desk.lookAtHome();
        await expectNoNewBill(desk);
        await desk.open(path, 'Not allowed');
        const answer = await sendEmptyBill(desk, emptyBills.get(path)!);
        expect(answer.includes(REFUSED), 'the server refuses a bill').toBe(true);
        const bill = unpaid.get(path);
        if (bill) await expectReadOnly(desk, bill);
      });
    }

    const counter = await clinic.desk('front_desk');
    await clinic.job('front_desk: books visits and does the IPD', counter, async () => {
      await counter.open('/opd/new', 'New visit');
      await expect(counter.button('Book visit')).toBeVisible();
      await expect(counter.button('Book only')).toHaveCount(0);
      await expect(counter.page.getByLabel('Amount received')).toHaveCount(0);
      if (!stay) return;
      await counter.page.goto(stay);
      await expect(factOf(counter, 'Admission no.')).toBeVisible({ timeout: PATIENCE });
      await expect(counter.button('Add')).toBeVisible();
      await counter.button('Take deposit').click();
      const dialog = counter.dialog('Take deposit');
      await expect(dialog.getByLabel('Amount received')).toBeVisible();
      await dialog.getByRole('button', { name: 'Go back' }).click();
      await expect(dialog).toBeHidden();
      const discharge = counter.main.getByRole('link', {
        name: 'Discharge',
        exact: true,
      });
      await counter.follow(discharge, /^Discharge /);
    });

    await clinic.job('the owner does everything', boss, async () => {
      for (const { path, title } of FORMS) {
        await boss.open(path, title);
        await expect(boss.button('Make bill')).toBeVisible();
        const bill = unpaid.get(path);
        if (!bill) continue;
        await boss.open(`/bills/${bill}`, /^Bill /);
        await expect(boss.button('Take payment')).toBeVisible();
        await expect(boss.main.getByText(REFUSED)).toHaveCount(0);
      }
    });
  } finally {
    await billing.turnOff();
  }

  // The switch was on before this test, so that is how it stays.
  if (hadSwitchOn) return;
  for (const { role, path, title } of FORMS) {
    const desk = await clinic.desk(role);
    await clinic.job(`${role}: makes bills again`, desk, async () => {
      await desk.lookAtHome();
      await desk.open(path, title);
      await expect(desk.button('Make bill')).toBeVisible();
      // Now for what is missing in it, so it was the switch that refused it before.
      const answer = await sendEmptyBill(desk, emptyBills.get(path)!);
      expect(answer.includes(INCOMPLETE), 'the server reads the bill').toBe(true);
      const bill = unpaid.get(path);
      if (!bill) return;
      await desk.open(`/bills/${bill}`, /^Bill /);
      await expect(desk.main.getByText(REFUSED)).toHaveCount(0);
    });
  }

  await clinic.job('the audit log says who turned the switch', boss, async () => {
    const who = await nameOf(boss);
    await boss.open('/reports/audit', 'Audit log');
    const rest = 'make bills and take payments in OPD, lab and pharmacy';
    await expectInAudit(
      boss,
      [`Let only the owner ${rest}`, `Let the staff ${rest}`],
      who
    );
  });
});

/** On the screens where this desk starts a bill on other days. */
async function expectNoNewBill(desk: Desk): Promise<void> {
  const LISTS: Record<string, [path: string, title: string, link: string][]> = {
    front_desk: [['/opd', 'OPD', 'Bill without a visit']],
    pharmacy: [
      ['/pharmacy', WORDS.pharmacyTitle, 'New sale'],
      ['/pharmacy/bills', 'Pharmacy bills', 'New sale'],
    ],
    lab: [
      ['/lab', 'Lab', 'New lab bill'],
      ['/lab/bills', 'Lab bills', 'New lab bill'],
    ],
  };
  for (const [path, title, link] of LISTS[desk.name]!) {
    await desk.open(path, title);
    await expect(desk.page.getByRole('link', { name: link })).toHaveCount(0);
  }
  if (desk.name === 'pharmacy') {
    const header = desk.page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'Add stock' })).toBeVisible();
  }
}

/**
 * Sends the empty bill of the owner with the session of the desk, past the closed form.
 * It has no patient and no lines, so the server never makes it, whoever sends it.
 */
async function sendEmptyBill(desk: Desk, bill: Request): Promise<string> {
  const headers = bill.headers();
  const answer = await desk.page.request.post(bill.url(), {
    headers: {
      accept: 'text/x-component',
      'content-type': headers['content-type']!,
      'next-action': headers['next-action']!,
      origin: new URL(bill.url()).origin,
    },
    data: bill.postDataBuffer()!,
  });
  return answer.text();
}

/** Looks at an unpaid bill, and does not press what shares it: that is written down. */
async function expectReadOnly(desk: Desk, bill: string): Promise<void> {
  await desk.open(`/bills/${bill}?pay=1`, /^Bill /);
  await expect(desk.main.getByText(REFUSED)).toBeVisible();
  await expect(desk.page.getByRole('dialog')).toHaveCount(0);
  await expect(desk.button('Take payment')).toHaveCount(0);
  await expect(desk.button('Copy link')).toBeVisible();
  await openPaper(desk);
}
