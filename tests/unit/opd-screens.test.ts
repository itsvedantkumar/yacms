import type * as Navigation from 'next/navigation';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { DoctorDay } from '@/app/(app)/opd/doctor-day';
import { DoctorStrip } from '@/app/(app)/opd/doctor-strip';
import { VisitBooked } from '@/app/(app)/opd/new/visit-booked';
import { VisitPane } from '@/app/(app)/opd/visit-pane';
import { Visits } from '@/app/(app)/patients/[id]/history';
import type { Actor } from '@/auth/permissions';
import { EmptyState } from '@/components/empty-state';
import { StatusBadge } from '@/components/status-badge';
import type { OpdDoctor, Visit } from '@/services/appointments';
import type { Service } from '@/services/catalog';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof Navigation>()),
  useRouter: () => ({ push: () => {} }),
}));

const date = '2026-12-23';
const visit: Visit = {
  ...{ id: 7, sittingId: 1, date, startTime: '10:00:00', tokenNo: 3 },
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
const locked: Actor = { ...front, staffBilling: false };
const withoutFee = { ...visit, feePaise: 0 };
const NO_FEE = renderToStaticMarkup(StatusBadge({ tone: 'quiet', children: 'No fee' }));
const NOT_COLLECTED = 'Fee not collected';

const doctorWith = (visits: Visit[]): OpdDoctor => ({
  ...{ id: 1, name: 'Dr Test', speciality: 'General Medicine', isAway: false },
  sittings: [
    { id: 1, startTime: '10:00:00', endTime: '13:00:00', maxPatients: 5, visits },
  ],
});
const listOf = (
  visits: Visit[],
  {
    services = [] as Service[] | null,
    mayTake = true,
    isAway = false,
    visitId = undefined as number | undefined,
  } = {}
) =>
  renderToStaticMarkup(
    DoctorDay({
      doctor: { ...doctorWith(visits), isAway },
      ...{ date, isPast: false, services, mayTake, visitId },
    })
  );
const paneOf = (shown: Visit) =>
  renderToStaticMarkup(
    VisitPane({
      ...{ actor: front, visit: shown, bill: null, services: [] },
      ...{ today: date, isAway: false, reviewCode: null },
    })
  );
const bookedPage = (shown: Visit, actor = front) =>
  renderToStaticMarkup(VisitBooked({ actor, visit: shown }));
const historyOf = ({ feePaise }: Visit) =>
  renderToStaticMarkup(
    Visits({
      ...{ patientId: 5, shown: 5 },
      visits: [
        {
          ...{ id: 7, date, startTime: '10:00:00', tokenNo: 3, visitType: 'new' },
          ...{ status: 'booked', doctorId: 1, doctorName: 'Dr Test', feePaise },
          ...{ billId: null, billNo: null, isAway: false },
        },
      ],
    }) as ReactNode
  );

/** The words on every button and link that looks like this one. */
const buttonsOf = (html: string, look: string) =>
  [...html.matchAll(/<(a|button)\b[^>]*data-button="(\w+)"[^>]*>(.*?)<\/\1>/g)]
    .filter(([, , variant]) => variant === look)
    .map(([, , , inside]) => inside!.replace(/<[^>]*>/g, ''));

test.each([
  ['the list', () => listOf([withoutFee]), () => listOf([visit], { services: null })],
  ['the pane', () => paneOf(withoutFee), null],
  ['"Visit booked"', () => bookedPage(withoutFee), () => bookedPage(visit)],
  ["the patient's page", () => historyOf(withoutFee), () => historyOf(visit)],
])('%s says "No fee" where none is due, and never that it waits', (_, free, due) => {
  expect(free()).toContain(NO_FEE);
  expect(free()).not.toContain(NOT_COLLECTED);
  if (!due) return;
  expect(due()).toContain(NOT_COLLECTED);
  expect(due()).not.toContain(NO_FEE);
});

test('a visit without a fee has nothing to collect, but an item can be added', () => {
  expect(paneOf(visit)).toContain('Collect ₹500');
  expect(paneOf(withoutFee)).not.toContain('Collect');
  expect(paneOf(withoutFee)).toContain('Add item');
  expect(bookedPage(withoutFee)).not.toContain('Collect');
});

test('after a booking without the fee, collecting it is the one main button', () => {
  expect(buttonsOf(bookedPage(visit), 'primary')).toEqual(['Collect ₹500']);
  // With nothing left to do for this patient it is the next one.
  expect(buttonsOf(bookedPage(withoutFee), 'primary')).toEqual(['New visit']);
});

test('after a booking by staff who may not bill, the fee is left to the owner', () => {
  const page = bookedPage(visit, locked);
  expect(page).toContain('Fee not collected. The owner takes the fee.');
  // Said once.
  expect(page.split(NOT_COLLECTED)).toHaveLength(2);
  expect(page).not.toContain('Collect ₹');
  expect(bookedPage(withoutFee, locked)).toContain(NO_FEE);
  expect(bookedPage(withoutFee, locked)).not.toContain(NOT_COLLECTED);
});

test('after a booking, only a patient registered lately is offered a welcome', () => {
  const WELCOME = 'Send welcome on WhatsApp';
  const of = (patient: Partial<Visit['patient']>) =>
    bookedPage({ ...visit, patient: { ...visit.patient, ...patient } });
  expect(of({})).toContain(WELCOME);
  expect(of({ phone: null })).not.toContain(WELCOME);
  expect(of({ welcomedAt: new Date() })).not.toContain(WELCOME);
  expect(of({ createdAt: new Date('2026-01-01T10:00:00Z') })).not.toContain(WELCOME);
});

const partPaid: Visit = {
  ...visit,
  bill: {
    ...{ id: 9, billNo: 'OPD/26-27/000009', status: 'issued', onIpdAccount: false },
    ...{ totalPaise: 50_000, paidPaise: 20_000, balancePaise: 30_000 },
  },
};

test('a row offers to collect what is owed, to whoever may take it', () => {
  expect(listOf([visit])).toContain('aria-label="Collect ₹500 from Asha"');
  expect(listOf([partPaid])).toContain('aria-label="Collect ₹300 from Asha"');
  // Writing the bill of a visit and taking money on a bill are two permissions.
  expect(listOf([visit], { services: null })).not.toContain('Collect ₹');
  expect(listOf([partPaid], { mayTake: false })).not.toContain('Collect ₹');
  expect(listOf([partPaid], { mayTake: false })).toContain('Part paid');
  expect(listOf([withoutFee])).not.toContain('Collect ₹');
  // In the open row too, where the button has another colour.
  expect(buttonsOf(listOf([visit], { visitId: visit.id }), 'secondary')).toEqual([
    'Print list',
    'Collect',
  ]);
});

test('a patient of a doctor who is away is called, and pays nothing before', () => {
  const list = listOf([visit], { isAway: true });
  expect(list).toContain('Doctor away');
  expect(list).toContain('href="tel:+919811111111"');
  expect(list).toContain(NOT_COLLECTED);
  expect(list).not.toContain('Collect ₹');
  expect(listOf([visit])).not.toContain('href="tel:');
  expect(listOf([visit])).toContain('9811111111');
});

test('a cancelled visit stays in its place, with the reason and nothing to do', () => {
  const cancelled: Visit = {
    ...visit,
    ...{ id: 8, tokenNo: 4, status: 'cancelled', cancelReason: 'Going out of town' },
  };
  const list = listOf([cancelled, { ...visit, id: 9, tokenNo: 5 }]);
  expect(list).toContain('Going out of town');
  expect(list).toContain('1 of 5 booked');
  expect(list.indexOf('visit=8')).toBeLessThan(list.indexOf('visit=9'));
  expect(list.split('Collect ₹')).toHaveLength(2);
  expect(listOf([cancelled])).toContain('>Cancelled</span>');
  // Nothing to print either.
  expect(listOf([cancelled])).not.toContain('Print list');
});

test('the doctors of a day are links that say who is full or away', () => {
  const strip = renderToStaticMarkup(
    DoctorStrip({
      doctors: [
        doctorWith([visit]),
        { ...doctorWith([]), id: 2, name: 'Dr Gone', isAway: true },
        {
          ...{ ...doctorWith([]), id: 3, name: 'Dr Busy' },
          sittings: [{ ...doctorWith([visit]).sittings[0]!, maxPatients: 1 }],
        },
      ],
      chosen: doctorWith([visit]),
      ...{ date, isPast: true },
    })
  );
  const words = [...strip.matchAll(/<a\b[^>]*>(.*?)<\/a>/g)].map(([, inside]) =>
    inside!.replace(/<[^>]*>/g, '')
  );
  expect(words).toEqual(['Dr Test1 of 5 booked', 'Dr GoneAway', 'Dr BusyFull']);
  // A day that is over is not changed any more.
  expect(strip).not.toContain('Mark doctor away');
});

test('what can be done with a sitting or a doctor looks like a button', () => {
  expect(buttonsOf(listOf([visit]), 'secondary')).toEqual(['Print list']);
  const doctor = doctorWith([]);
  const strip = renderToStaticMarkup(
    DoctorStrip({ doctors: [doctor], chosen: doctor, date, isPast: false })
  );
  expect(buttonsOf(strip, 'secondary')).toEqual(['Mark doctor away']);
});

test('a sitting without visits is an empty list like any other', () => {
  expect(listOf([])).toContain(
    renderToStaticMarkup(EmptyState({ title: 'No visits booked' }))
  );
});
