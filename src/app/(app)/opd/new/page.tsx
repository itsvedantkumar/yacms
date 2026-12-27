import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { can } from '@/auth/permissions';
import { dayParam } from '@/components/date-filter';
import { formKey } from '@/components/form-key';
import { Page } from '@/components/page';
import { toPatientHit } from '@/components/patients/patient-hit';
import { getDb } from '@/db/client';
import { followUpWindows, getVisit, openSittings } from '@/services/appointments';
import { listServices } from '@/services/catalog';
import { getPatient } from '@/services/patients';
import { VisitBooked } from './visit-booked';
import { VisitForm } from './visit-form';

export const metadata: Metadata = { title: 'New visit' };

/**
 * `patient` starts the form with this patient; `booked` shows a visit just made, or
 * just moved from the day in `movedFrom`.
 */
type Props = {
  searchParams: Promise<{ patient?: string; booked?: string; movedFrom?: string }>;
};

export default async function NewVisitPage({ searchParams }: Props) {
  const actor = await requirePermission('appointment.manage');
  const params = await searchParams;
  const { patient, booked, movedFrom } = params;
  const db = await getDb();

  if (booked) {
    const visit = await orNotFound(getVisit(db, actor, idParam(booked)));
    if (visit.status === 'cancelled') redirect(`/opd?date=${visit.date}`);
    return (
      <VisitBooked
        actor={actor}
        visit={visit}
        movedFrom={movedFrom && dayParam(movedFrom)}
      />
    );
  }

  const patientId = patient ? idParam(patient) : null;
  const services = await listServices(db, actor, 'opd', { activeOnly: true });
  const { today, asOf, doctors } = await openSittings(db, actor);
  return (
    <Page title="New visit" back={{ href: '/opd', label: 'Back to OPD' }} flush>
      <VisitForm
        key={formKey(params)}
        today={today}
        openedAt={asOf.toISOString()}
        doctors={doctors}
        services={services}
        mayCollect={can(actor, 'bill.create.opd')}
        initial={
          patientId === null
            ? undefined
            : {
                patient: toPatientHit(await orNotFound(getPatient(db, actor, patientId))),
                followUps: await followUpWindows(db, actor, { patientId }),
              }
        }
      />
    </Page>
  );
}
