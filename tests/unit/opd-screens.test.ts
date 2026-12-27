import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { DoctorDay } from '@/app/(app)/opd/doctor-day';
import { DoctorStrip } from '@/app/(app)/opd/doctor-strip';
import { VisitBooked } from '@/app/(app)/opd/new/visit-booked';
import { VisitPane } from '@/app/(app)/opd/visit-pane';
import { History } from '@/app/(app)/patients/[id]/history';
import { EmptyState } from '@/components/empty-state';
import { StatusBadge } from '@/components/status-badge';
import type { OpdDoctor, Visit } from '@/services/appointments';

const date = '2026-12-23';
const actor = { id: 1, role: 'front_desk', name: 'Meera' } as const;
const visit: Visit = {
  ...{ id: 7, sittingId: 1, date, startTime: '10:00:00', tokenNo: 3 },
  ...{ visitType: 'new', status: 'booked', cancelReason: null },
  doctor: { id: 1, name: 'Dr Test' },
  patient: {
    ...{ id: 5, uhid: 'TST-000005', name: 'Asha', sex: 'female' },
    ...{ dob: '1990-01-01', phone: '9811111111' },
  },
  feePaise: 50_000,
  bill: null,
};
const withoutFee = { ...visit, feePaise: 0 };
const NO_FEE = renderToStaticMarkup(StatusBadge({ tone: 'quiet', children: 'No fee' }));
const NOT_COLLECTED = 'Fee not collected';

const doctorWith = (visits: Visit[]): OpdDoctor => ({
  ...{ id: 1, name: 'Dr Test', speciality: 'General Medicine', isAway: false },
  sittings: [
    { id: 1, startTime: '10:00:00', endTime: '13:00:00', maxPatients: 5, visits },
  ],
});
const listOf = (visits: Visit[]) =>
  renderToStaticMarkup(DoctorDay({ doctor: doctorWith(visits), date, isPast: false }));
const paneOf = (shown: Visit) =>
  renderToStaticMarkup(
    VisitPane({
      actor,
      visit: shown,
      bill: null,
      services: [],
      today: date,
      isAway: false,
    })
  );
const bookedPage = (shown: Visit) =>
  renderToStaticMarkup(VisitBooked({ actor, visit: shown }));
const historyOf = ({ feePaise }: Visit) =>
  renderToStaticMarkup(
    History({
      actor,
      ...{ patientId: 5, bills: [], admissions: [], shown: 5 },
      visits: [
        {
          ...{ id: 7, date, startTime: '10:00:00', tokenNo: 3, visitType: 'new' },
          ...{ status: 'booked', doctorName: 'Dr Test', feePaise },
          ...{ billId: null, billNo: null },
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
  ['the list', () => listOf([withoutFee]), () => listOf([visit])],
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
  expect(paneOf(visit)).toContain('Collect fee');
  expect(paneOf(withoutFee)).not.toContain('Collect fee');
  expect(paneOf(withoutFee)).not.toContain('Fee to collect');
  expect(paneOf(withoutFee)).toContain('Add item or discount');
  expect(bookedPage(withoutFee)).not.toContain('Collect fee');
});

test('after a booking without the fee, collecting it is the one main button', () => {
  expect(buttonsOf(bookedPage(visit), 'primary')).toEqual(['Collect fee']);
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
