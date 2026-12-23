import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { listOpd } from '@/services/appointments';
import { listServices } from '@/services/catalog';
import { dayLabel } from './day-label';
import { DoctorDay } from './doctor-day';

export const metadata: Metadata = { title: 'OPD' };

type Props = { searchParams: Promise<{ date?: string }> };

export default async function OpdPage({ searchParams }: Props) {
  const actor = await requirePermission('appointment.manage');
  const today = istDate();
  const date = dayParam((await searchParams).date);
  const db = await getDb();
  const doctors = await listOpd(db, actor, { date });
  const services = await listServices(db, actor, 'opd', { activeOnly: true });
  return (
    <>
      <PageHeader
        title={date === today ? "Today's OPD" : 'OPD'}
        subtitle={dayLabel(date, today)}
      >
        <LinkButton href="/opd/bill/new">Bill without a visit</LinkButton>
        <LinkButton href="/opd/new" variant="primary">
          New OPD visit
        </LinkButton>
      </PageHeader>
      <DateFilter action="/opd" date={date}>
        {date !== today && <LinkButton href="/opd">Back to today</LinkButton>}
      </DateFilter>
      {doctors.length === 0 ? (
        <EmptyState title="No doctor sits on this day">
          Choose another date above. The owner sets the sittings in Settings.
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {doctors.map((doctor) => (
            <DoctorDay
              key={doctor.id}
              doctor={doctor}
              date={date}
              isPast={date < today}
              services={services}
            />
          ))}
        </div>
      )}
    </>
  );
}
