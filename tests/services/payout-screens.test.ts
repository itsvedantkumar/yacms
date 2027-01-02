import { randomUUID } from 'node:crypto';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import BillPage from '@/app/(app)/bills/[id]/page';
import PrintBillPage from '@/app/(app)/bills/[id]/print/page';
import InterimPage from '@/app/(app)/ipd/[id]/interim/page';
import StayPage from '@/app/(app)/ipd/[id]/page';
import PatientPage from '@/app/(app)/patients/[id]/page';
import PrintPaymentPage from '@/app/(app)/payments/[id]/print/page';
import StatementPage from '@/app/(app)/statement/[patientId]/page';
import SharedReceiptPage from '@/app/r/[token]/page';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  addCharge,
  admitPatient,
  dischargeAndBill,
  removeCharge,
} from '@/services/admissions';
import { cancelBill, createShareLink, recordPayment } from '@/services/bills';
import { listPayoutHeads, savePayoutSplit } from '@/services/payouts';
import { createTestDb, type TestDb } from '../helpers/db';
import { makeActor, makeDoctor, makePatient, updateSettings } from '../helpers/fixtures';

const session = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock('@/auth/session', () => session);
const client = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@/db/client', () => client);
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'one-sign-in' }) }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  usePathname: () => '/',
}));

let testDb: TestDb;
let db: Db;
let owner: Actor;
let front: Actor;
let doctorId: number;
let surgeon: number;
let anaesthetist: number;
let patientId: number;
let admissionId: number;
let chargeId: number;
let paymentId: number;

beforeAll(async () => {
  testDb = await createTestDb();
  db = testDb.db;
  client.getDb.mockResolvedValue(db);
  await updateSettings(db, { clinicName: 'Example Clinic' });
  owner = await makeActor(db, 'owner');
  front = await makeActor(db, 'front_desk');
  doctorId = (await makeDoctor(db, { name: 'Dr Knife' })).id;
  const heads = await listPayoutHeads(db, front);
  [surgeon, anaesthetist] = heads.map(({ id }) => id) as [number, number];
});
afterAll(() => testDb.close());
/** A stay with Rs 45,000 charged and a deposit of Rs 1,000. */
beforeEach(async () => {
  patientId = (await makePatient(db, { createdBy: front.id })).id;
  ({ admissionId } = await admitPatient(db, front, { patientId, doctorId }));
  ({ chargeId } = await addCharge(db, front, {
    ...{ admissionId, description: 'Operation', amountPaise: 4_500_000 },
  }));
  ({ paymentId } = await recordPayment(db, front, {
    ...{ requestId: randomUUID(), admissionId, mode: 'cash', amountPaise: 100_000 },
  }));
});

const split = () =>
  savePayoutSplit(db, front, {
    admissionId,
    rows: [
      { headId: surgeon, doctorId, amountPaise: 1_234_500 },
      { headId: anaesthetist, amountPaise: 543_200 },
    ],
  });
const discharge = () =>
  dischargeAndBill(db, front, {
    ...{ requestId: randomUUID(), admissionId, discountPaise: 0, payments: [] },
  });

type Page = (props: {
  params: Promise<{ id: string; patientId: string; token: string }>;
  searchParams: Promise<Record<string, string>>;
}) => Promise<ReactElement>;

/** The page as this person gets it. */
async function htmlOf(page: Page, actor: Actor | null, id: number | string) {
  session.requireUser.mockResolvedValue(actor);
  const params = Promise.resolve({
    ...{ id: String(id), patientId: String(id), token: String(id) },
  });
  const html = renderToStaticMarkup(
    await page({ params, searchParams: Promise.resolve({}) })
  );
  return html.replaceAll('&#x27;', "'");
}
const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('the stay, its final bill and the patient show the split to the desk', async () => {
  await split();
  const rows = 'Surgeon, Dr Knife ₹12,345 Anaesthetist ₹5,432 Example Clinic ₹27,223';
  const pages: [Page, number][] = [
    [StayPage, admissionId],
    [PatientPage, patientId],
  ];
  const expectShown = async () => {
    for (const [page, id] of pages) {
      const text = textOf(await htmlOf(page, front, id));
      expect.soft(text, page.name).toContain('Payout split');
      expect.soft(text, page.name).toContain(rows);
    }
  };
  await expectShown();

  const { billId } = await discharge();
  pages.push([BillPage, billId]);
  await expectShown();
  const bill = textOf(await htmlOf(BillPage, front, billId));
  expect(bill).toContain(`Never printed. Saved by ${front.name}, `);

  // It belongs to the stay, which has no final bill any more.
  await cancelBill(db, owner, { billId, reason: 'Charge missing' });
  expect(await htmlOf(BillPage, front, billId)).not.toContain('Payout');
});

test.each(['pharmacy', 'lab'] as const)(
  'the %s sees the patient without the split',
  async (role) => {
    await split();
    const html = await htmlOf(PatientPage, await makeActor(db, role), patientId);
    // The admission itself is there.
    expect(html).toContain('>Admissions</caption>');
    for (const word of ['Payout', 'Surgeon', '12,345', '5,432']) {
      expect(html).not.toContain(word);
    }
  }
);

test('the desk enters a split once, and the owner changes it', async () => {
  const stayFor = (actor: Actor) => htmlOf(StayPage, actor, admissionId);
  expect(await stayFor(front)).toContain('>Add payout split</button>');
  await split();

  const desk = await stayFor(front);
  expect(desk).not.toContain('>Add payout split</button>');
  expect(desk).not.toContain('>Change</button>');
  expect(textOf(desk)).toContain('Only the owner can change it.');
  const boss = await stayFor(owner);
  expect(boss).toContain('>Change</button>');
  expect(textOf(boss)).not.toContain('Only the owner can change it.');

  await removeCharge(db, front, { chargeId, reason: 'Wrong patient' });
  expect(textOf(await stayFor(front))).toContain(
    'The rows are ₹17,777 more than the total so far. The owner must correct the split.'
  );
});

test('without anything charged there is no split to enter', async () => {
  await removeCharge(db, front, { chargeId, reason: 'Wrong patient' });
  expect(await htmlOf(StayPage, front, admissionId)).not.toContain('Payout');
  expect(await htmlOf(StayPage, front, admissionId)).not.toContain('payout');
  // Nobody is asked to look at an empty column.
  expect(await htmlOf(PatientPage, front, patientId)).not.toContain('Payout');
});

test('no paper and no shared link has anything of the split', async () => {
  await split();
  // Each with something that proves it is the paper of this stay.
  const papers: [name: string, html: string, proof: string][] = [
    ['interim bill', await htmlOf(InterimPage, front, admissionId), '₹45,000'],
    ['statement', await htmlOf(StatementPage, front, patientId), '₹45,000'],
    ['deposit receipt', await htmlOf(PrintPaymentPage, front, paymentId), '₹1,000'],
  ];
  const { billId } = await discharge();
  const token = (await createShareLink(db, front, billId)).url.split('/r/')[1]!;
  papers.push(
    ['final bill', await htmlOf(PrintBillPage, front, billId), '₹45,000'],
    ['shared link', await htmlOf(SharedReceiptPage, null, token), '₹45,000'],
    ['later statement', await htmlOf(StatementPage, front, patientId), '₹45,000']
  );
  for (const [name, html, proof] of papers) {
    expect(html, name).toContain(proof);
    for (const word of ['Payout', 'Surgeon', 'Anaesthetist', '12,345', '5,432']) {
      expect(html, name).not.toContain(word);
    }
  }
});
