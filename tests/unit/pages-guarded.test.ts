import { redirect } from 'next/navigation';
import { beforeEach, expect, test, vi } from 'vitest';
import { mainJob, menuGroups, ROUTES } from '@/app/(app)/nav';
import { can, type Role } from '@/auth/permissions';
import { bills, billType, payments } from '@/db/schema';
import { createTestDb } from '../helpers/db';
import { makeAdmission, makeDoctor, makePatient, makeUser } from '../helpers/fixtures';

const requireUser = vi.hoisted(() => vi.fn());
vi.mock('@/auth/session', () => ({ requireUser }));
// A page that gets this far has let someone in.
const getDb = vi.hoisted(() => vi.fn());
vi.mock('@/db/client', () => ({ getDb }));

type Page = (props: {
  params: Promise<object>;
  searchParams: Promise<object>;
}) => unknown;

// Brackets in a folder name are a pattern to glob, so "(app)" is picked out here.
const pages = Object.fromEntries(
  Object.entries(import.meta.glob<{ default: Page }>('/src/app/**/page.tsx')).filter(
    ([file]) => file.startsWith('/src/app/(app)/')
  )
);
const routeOf = (file: string) =>
  file.replace('/src/app/(app)', '').replace(/\/page\.tsx$/, '') || '/';

const ROLES: Role[] = ['owner', 'front_desk', 'pharmacy', 'lab', 'doctor'];

beforeEach(() => {
  requireUser.mockReset();
  getDb.mockReset().mockRejectedValue(new Error('reached the database'));
});

/** Where the page sends this visitor, or null when it lets them in. */
async function redirectOf(file: string, id = 1): Promise<string | null> {
  const { default: page } = await pages[file]!();
  const params = Promise.resolve({ id: String(id), patientId: String(id) });
  try {
    await page({ params, searchParams: Promise.resolve({}) });
  } catch (error) {
    const digest = String((error as { digest?: string }).digest);
    return digest.startsWith('NEXT_REDIRECT') ? digest.split(';')[2]! : null;
  }
  return null;
}

test.each(Object.keys(pages))('%s lets in only who may see it', async (file) => {
  const route = routeOf(file);
  expect(Object.keys(ROUTES)).toContain(route);

  requireUser.mockImplementation(async () => redirect('/login'));
  expect(await redirectOf(file)).toBe('/login');
  // With any option it could let in someone who has not replaced a temporary password.
  expect(requireUser.mock.calls.flat()).toEqual([]);

  const permission = ROUTES[route as keyof typeof ROUTES];
  if (permission === null) return;
  for (const role of ROLES) {
    const actor = { id: 1, role, name: 'Test' };
    requireUser.mockImplementation(async () => actor);
    const expected = can(actor, permission) ? null : '/not-allowed';
    expect([role, await redirectOf(file)]).toEqual([role, expected]);
  }
});

test.each<[role: Role, staffBilling: boolean, label: string | undefined]>([
  ['pharmacy', true, 'New sale'],
  ['pharmacy', false, 'Add stock'],
  ['lab', true, 'New lab bill'],
  ['lab', false, undefined],
  // Books visits also where only the owner takes the fees.
  ['front_desk', true, 'New visit'],
  ['front_desk', false, 'New visit'],
  ['owner', false, 'New visit'],
  ['doctor', true, undefined],
  ['doctor', false, undefined],
])('the main job of the %s with staff billing %s is %s', (role, staffBilling, label) => {
  const actor = { id: 1, role, name: 'Test', staffBilling };
  expect(mainJob(actor)?.label).toBe(label);
});

test('a doctor may open only Home, summaries and the pages about the own login', () => {
  const doctor = { id: 1, role: 'doctor', name: 'Test', doctorId: 1 } as const;
  const open = Object.entries(ROUTES).filter(
    ([, permission]) => permission === null || can(doctor, permission)
  );
  // The bills and receipts are refused by what they are, in the test below, and the
  // summaries of other doctors in `summaries.test.ts`.
  expect(open.map(([route]) => route)).toEqual([
    ...['/', '/not-allowed', '/change-password', '/ipd/[id]/summary'],
    ...['/bills/[id]', '/bills/[id]/print', '/payments/[id]/print'],
  ]);
  const menu = menuGroups(doctor).map(({ title, items }) => [
    title,
    ...items.map(({ label }) => label),
  ]);
  expect(menu).toEqual([['Clinic', 'Home']]);
  expect(mainJob(doctor)).toBeNull();
});

test('a doctor opens no bill and no receipt, whatever it is for', async () => {
  const { db, close } = await createTestDb();
  try {
    getDb.mockReset().mockResolvedValue(db);
    const { id: createdBy } = await makeUser(db, { role: 'owner' });
    const { id: doctorId } = await makeDoctor(db);
    const { id: patientId } = await makePatient(db, { createdBy });
    const { id: admissionId } = await makeAdmission(db, {
      ...{ patientId, doctorId, createdBy },
    });
    const pay = async (target: { billId: number } | { admissionId: number }) => {
      const requestId = crypto.randomUUID();
      const [payment] = await db
        .insert(payments)
        .values({
          ...{ receiptNo: requestId, requestId, kind: 'payment', mode: 'cash' },
          ...{ amountPaise: 100, patientId, receivedBy: createdBy, ...target },
        })
        .returning({ id: payments.id });
      return payment!.id;
    };
    const opened: [route: string, id: number][] = [
      ['/payments/[id]/print', await pay({ admissionId })],
    ];
    for (const type of billType.enumValues) {
      const requestId = crypto.randomUUID();
      const [bill] = await db
        .insert(bills)
        .values({
          ...{ billNo: requestId, requestId, type, status: 'issued', docTitle: 'Bill' },
          // The doctor's own patient, which opens nothing either.
          ...{ taxed: false, patientId, doctorId, admissionId, createdBy },
          ...{ subtotalPaise: 100, discountPaise: 0, taxablePaise: 100, taxPaise: 0 },
          ...{ roundOffPaise: 0, totalPaise: 100 },
        })
        .returning({ id: bills.id });
      opened.push(
        ['/bills/[id]', bill!.id],
        ['/bills/[id]/print', bill!.id],
        ['/payments/[id]/print', await pay({ billId: bill!.id })]
      );
    }
    for (const [role, expected] of [
      ['doctor', '/not-allowed'],
      ['owner', null],
    ] as const) {
      requireUser.mockImplementation(async () => ({ id: 1, role, name: 'T', doctorId }));
      for (const [route, id] of opened) {
        const file = `/src/app/(app)${route}/page.tsx`;
        expect([role, route, id, await redirectOf(file, id)]).toEqual([
          ...[role, route, id, expected],
        ]);
      }
    }
  } finally {
    await close();
  }
});
