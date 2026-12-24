import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { DayAndSitting } from '@/app/(app)/opd/new/day-and-sitting';
import type { OpenSitting } from '@/services/appointments';

const TODAY = '2026-12-24';
const NOT_CHOSEN = { sittingId: 'Choose a sitting.' };

function show(closed: OpenSitting['closed'] | 'none') {
  const sitting = {
    id: 1,
    date: TODAY,
    startTime: '10:00:00',
    endTime: '13:00:00',
    booked: 3,
    maxPatients: 3,
    nextToken: 4,
    isOver: false,
    closed: closed === 'none' ? null : closed,
  } as OpenSitting;
  const doctor = { name: 'Dr Test One', sittings: closed === 'none' ? [] : [sitting] };
  return renderToStaticMarkup(
    createElement(DayAndSitting, {
      today: TODAY,
      date: TODAY,
      onDate: () => {},
      doctors: [doctor],
      doctor,
      sittingId: null,
      onSitting: () => {},
      errors: NOT_CHOSEN,
    })
  );
}

test('without a free sitting the mistake is said at the day', () => {
  for (const html of [show('none'), show('full')]) {
    expect(html).toContain('Choose a day with a free sitting.');
    expect(html).toMatch(/<select[^>]*aria-invalid="true"/);
    expect(html).not.toContain('Choose a sitting.');
  }
});

test('with a free sitting it is said at the sittings', () => {
  const html = show(null);
  expect(html).toContain('Choose a sitting.');
  expect(html).not.toMatch(/<select[^>]*aria-invalid="true"/);
});
