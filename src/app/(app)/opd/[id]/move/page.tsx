import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { formatTime } from '@/components/format';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { PatientLines } from '@/components/patients/patient-hit';
import { getDb } from '@/db/client';
import { sittingsToMoveTo } from '@/services/appointments';
import { dayLabel } from '../../day-label';
import { MoveForm } from './move-form';

export const metadata: Metadata = { title: 'Move visit' };

type Props = { params: Promise<{ id: string }> };

export default async function MoveVisitPage({ params }: Props) {
  const actor = await requirePermission('appointment.manage');
  const appointmentId = idParam((await params).id);
  const { visit, today, sittings } = await orNotFound(
    sittingsToMoveTo(await getDb(), actor, { appointmentId })
  );
  if (visit.status === 'cancelled') redirect(`/opd?date=${visit.date}`);
  const { doctor, date, startTime, tokenNo, patient, bill } = visit;
  return (
    <Page
      title="Move visit"
      back={{ href: `/opd?visit=${appointmentId}`, label: 'Back to OPD' }}
      width="form"
    >
      <Panel className="space-y-5">
        <div>
          <PatientLines patient={patient} />
          <p className="mt-2 tabular-nums">
            Now: {doctor.name}, {dayLabel(date, today)},{' '}
            <span className="whitespace-nowrap">{formatTime(startTime)}</span>,{' '}
            <span className="whitespace-nowrap">token {tokenNo}</span>
          </p>
          <p className="text-quiet">
            {bill
              ? 'The bill moves along. The patient gets a new token.'
              : 'The patient gets a new token.'}
          </p>
        </div>
        <MoveForm
          appointmentId={appointmentId}
          today={today}
          from={{ date, startTime }}
          doctor={{ name: doctor.name, sittings }}
        />
      </Panel>
    </Page>
  );
}
