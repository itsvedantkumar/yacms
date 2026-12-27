import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { VisitPane } from '@/app/(app)/opd/visit-pane';
import type { Visit } from '@/services/appointments';

const actor = { id: 1, role: 'front_desk', name: 'Meera' } as const;
const visit: Visit = {
  ...{ id: 7, sittingId: 1, date: '2026-12-23', startTime: '10:00:00', tokenNo: 3 },
  ...{ visitType: 'new', status: 'booked', cancelReason: null },
  doctor: { id: 1, name: 'Dr Test' },
  patient: {
    ...{ id: 5, uhid: 'TST-000005', name: 'Asha', sex: 'female' },
    ...{ dob: '1990-01-01', phone: '9811111111' },
  },
  feePaise: 50_000,
  bill: null,
};
const paneOn = (today: string, isAway: boolean) =>
  renderToStaticMarkup(
    VisitPane({ actor, visit, bill: null, services: [], today, isAway })
  );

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
