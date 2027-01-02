import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { can } from '@/auth/permissions';
import { LinkButton } from '@/components/button';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { Page } from '@/components/page';
import { Split } from '@/components/split';
import { StartButton } from '@/components/start-button';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { squareCode } from '@/domain/square-code';
import { getVisit, listOpd, type OpdDoctor } from '@/services/appointments';
import { getBill } from '@/services/bills';
import { listServices } from '@/services/catalog';
import { getMessageSettings } from '@/services/settings';
import { dayLabel } from './day-label';
import { DoctorDay } from './doctor-day';
import { DoctorStrip } from './doctor-strip';
import { findChosen } from './find-chosen';
import { opdHref } from './opd-href';
import { VisitPane } from './visit-pane';

export const metadata: Metadata = { title: 'OPD' };

type Param = string | string[] | undefined;
/**
 * What is on screen is all in the address. A `visit` alone opens its day and doctor, and
 * what does not fit together or does not exist is ignored.
 */
type Props = { searchParams: Promise<{ date?: Param; doctor?: Param; visit?: Param }> };

export default async function OpdPage({ searchParams }: Props) {
  const actor = await requirePermission('appointment.manage');
  const params = await searchParams;
  const db = await getDb();
  const mayBill = can(actor, 'bill.create.opd');
  const today = istDate();
  const date =
    dayParam(params.date, '') ||
    ((await findChosen(params.visit, (id) => getVisit(db, actor, id)))?.date ?? today);
  const doctors = await listOpd(db, actor, { date, visitId: Number(params.visit) });
  const doctor =
    doctors.find(({ id }) => String(id) === params.doctor) ??
    doctors.find((other) => findVisit(other, params.visit)) ??
    doctors[0];

  const page = {
    title: 'OPD',
    subtitle: dayLabel(date, today),
    actions: (
      <>
        {mayBill && <LinkButton href="/opd/bill/new">Bill without a visit</LinkButton>}
        <StartButton actor={actor} href="/opd/new" isMain />
      </>
    ),
  };
  const dayFilter = (
    <DateFilter action="/opd" date={date}>
      {date !== today && (
        <LinkButton href={doctor ? opdHref({ doctor: doctor.id }) : '/opd'}>
          Back to today
        </LinkButton>
      )}
      {doctor && <input type="hidden" name="doctor" value={doctor.id} />}
    </DateFilter>
  );
  if (!doctor) {
    return (
      <Page {...page} filters={dayFilter}>
        <EmptyState title="No doctor sits on this day">
          Choose another date above. The owner sets the sittings in Settings.
        </EmptyState>
      </Page>
    );
  }
  const visit = findVisit(doctor, params.visit);
  const [services, bill, clinic] = await Promise.all([
    mayBill ? listServices(db, actor, 'opd', { activeOnly: true }) : null,
    visit?.bill ? getBill(db, actor, visit.bill.id) : null,
    visit?.canAskReview ? getMessageSettings(db) : null,
  ]);
  const isPast = date < today;
  return (
    <Page
      {...page}
      filters={
        <DoctorStrip doctors={doctors} chosen={doctor} date={date} isPast={isPast}>
          {dayFilter}
        </DoctorStrip>
      }
    >
      <Split
        mode="sheet"
        listHref={opdHref({ date, doctor: doctor.id })}
        hint="Choose a visit to see its fee here."
        pane={
          visit && (
            <VisitPane
              key={visit.id}
              actor={actor}
              visit={visit}
              bill={bill}
              services={services ?? []}
              today={today}
              isAway={doctor.isAway}
              reviewCode={clinic?.reviewUrl ? squareCode(clinic.reviewUrl) : null}
            />
          )
        }
      >
        <DoctorDay
          doctor={doctor}
          date={date}
          isPast={isPast}
          visitId={visit?.id}
          services={services}
          mayTake={can(actor, 'payment.take.opd')}
        />
      </Split>
    </Page>
  );
}

const findVisit = ({ sittings }: OpdDoctor, visit: Param) =>
  sittings.flatMap(({ visits }) => visits).find(({ id }) => String(id) === visit);
