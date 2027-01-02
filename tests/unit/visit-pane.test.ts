import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { VisitPane } from '@/app/(app)/opd/visit-pane';
import { BILL } from '@/app/(site)/style-guide/samples';
import type { Actor } from '@/auth/permissions';
import type { Visit } from '@/services/appointments';
import type { BillView } from '@/services/bills';

const visit: Visit = {
  ...{ id: 7, sittingId: 1, date: '2026-12-23', startTime: '10:00:00', tokenNo: 3 },
  ...{ visitType: 'new', status: 'booked', cancelReason: null },
  doctor: { id: 1, name: 'Dr Test' },
  patient: {
    ...{ id: 5, uhid: 'TST-000005', name: 'Asha', sex: 'female' },
    ...{ dob: '1990-01-01', phone: '9811111111' },
    ...{ createdAt: new Date(), welcomedAt: null },
  },
  ...{ canAskReview: false, reviewAskedAt: null, viaAssistant: false },
  feePaise: 50_000,
  bill: null,
};
const front: Actor = { id: 1, role: 'front_desk', name: 'Meera' };
const NO_CODE = null as { size: number; path: string } | null;
const paneOf = (
  shown: Visit,
  {
    today = visit.date,
    isAway = false,
    actor = front,
    bill = null as BillView | null,
    reviewCode = NO_CODE,
  } = {}
) => {
  const more = { bill, services: [], reviewCode };
  return renderToStaticMarkup(VisitPane({ actor, visit: shown, today, isAway, ...more }));
};
const paneOn = (today: string, isAway: boolean) => paneOf(visit, { today, isAway });

test('a visit can be moved until its day is over', () => {
  for (const isAway of [false, true]) {
    expect(paneOn('2026-12-22', isAway)).toContain('href="/opd/7/move"');
    expect(paneOn('2026-12-23', isAway)).toContain('href="/opd/7/move"');
    const after = paneOn('2026-12-24', isAway);
    expect(after).not.toContain('/move"');
    expect(after).toContain('Cancel visit');
  }
});

test('when the doctor was away the pane says what can still be done', () => {
  expect(paneOn('2026-12-23', true)).toContain('Call the patient and move the visit.');
  const after = paneOn('2026-12-24', true);
  expect(after).toContain('Call the patient and book a new visit.');
  expect(after).not.toContain('move the visit');
});

const TAKES_FEE = 'Fee not collected. The owner takes the fee.';

test('who may not bill sees that the fee is still to come, and no form for it', () => {
  const locked = { ...front, staffBilling: false };
  const pane = paneOf(visit, { actor: locked });
  expect(pane).toContain(TAKES_FEE);
  expect(pane).not.toContain('<form');
  expect(pane).toContain('Move visit');

  const free = paneOf({ ...visit, feePaise: 0 }, { actor: locked });
  expect(free).toContain('No fee');
  expect(free).not.toContain('Fee not collected');
  expect(free).not.toContain('<form');

  for (const actor of [front, { ...locked, role: 'owner' as const }]) {
    expect(paneOf(visit, { actor })).toContain('Collect ₹500');
    expect(paneOf(visit, { actor })).not.toContain(TAKES_FEE);
  }
});

test('items go on the bill of a visit until 7 days after its day', () => {
  const ADD = 'aria-label="Add item for Asha"';
  const billed = { ...visit, bill: BILL.bill };
  const paneWithBill = (options: Parameters<typeof paneOf>[1] = {}) =>
    paneOf(billed, { bill: BILL, ...options });
  expect(paneWithBill()).toContain(ADD);
  expect(paneWithBill({ today: '2026-12-30' })).toContain(ADD);
  expect(paneWithBill({ today: '2026-12-31' })).not.toContain(ADD);
  expect(paneWithBill({ actor: { ...front, staffBilling: false } })).not.toContain(ADD);
  expect(paneWithBill({ isAway: true })).not.toContain(ADD);
  // Before there is a bill, items are added while the fee is collected.
  expect(paneOf(visit)).not.toContain(ADD);
});

test('a review is asked for once, and not while the patient has to be called', () => {
  const ASK = 'Ask for a Google review';
  const seen = { ...visit, canAskReview: true };
  expect(paneOf(seen)).toContain(ASK);
  expect(paneOf(visit)).not.toContain(ASK);
  expect(paneOf(seen, { isAway: true })).not.toContain(ASK);

  const reviewAskedAt = new Date('2026-12-23T10:35:00Z');
  const asked = paneOf({ ...seen, reviewAskedAt });
  expect(asked).not.toContain(ASK);
  expect(asked).toContain('Review asked 4:05 pm');
  // The next day the time alone would be read as that of today.
  const later = paneOf({ ...seen, reviewAskedAt }, { today: '2026-12-24' });
  expect(later).toContain('Review asked 23 Dec 2026, 4:05 pm');
});

test('the review code is offered with the request and stays after it', () => {
  const CODE = 'Show review code';
  const reviewCode = { size: 2, path: 'M0 0h1v1h-1z' };
  const seen = { ...visit, canAskReview: true };
  expect(paneOf(seen, { reviewCode })).toContain(CODE);

  const reviewAskedAt = new Date('2026-12-23T10:35:00Z');
  const asked = paneOf({ ...seen, reviewAskedAt }, { reviewCode });
  expect(asked).toContain('Review asked 4:05 pm');
  expect(asked).toContain(CODE);

  expect(paneOf(visit, { reviewCode })).not.toContain(CODE);
  expect(paneOf(seen)).not.toContain(CODE);
  expect(paneOf(seen, { reviewCode, isAway: true })).not.toContain(CODE);
});
