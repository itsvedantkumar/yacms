import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { linkClass } from '@/components/button';
import { type Column, DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatTime } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { formatINR } from '@/domain/money';
import { listDoctorsWithSittings, type Sitting } from '@/services/doctors';
import { AddDoctorButton } from './add-doctor-button';
import { WEEKDAYS } from './weekdays';

export const metadata: Metadata = { title: 'Doctors' };

type Row = Awaited<ReturnType<typeof listDoctorsWithSittings>>[number];

const COLUMNS: Column<Row>[] = [
  {
    header: 'Doctor',
    cell: ({ id, name, speciality, isActive }) => (
      <>
        <Link href={`/settings/doctors/${id}`} className={linkClass}>
          {name}
        </Link>
        <span className="block text-small font-normal text-quiet">{speciality}</span>
        {!isActive && <StatusBadge tone="quiet">Off the list</StatusBadge>}
      </>
    ),
  },
  { header: 'Sittings', cell: ({ sittings }) => <Sittings sittings={sittings} /> },
  {
    header: 'New visit',
    isNumber: true,
    cell: ({ newFeePaise }) => formatINR(newFeePaise),
  },
  {
    header: 'Follow-up',
    isNumber: true,
    cell: ({ followUpFeePaise, followUpDays }) => (
      <>
        {formatINR(followUpFeePaise)}
        <span className="block text-small text-quiet">within {followUpDays} days</span>
      </>
    ),
  },
  {
    header: 'Share',
    isNumber: true,
    cell: ({ shareBp }) => `${shareBp / 100}%`,
  },
];

export default async function DoctorsPage() {
  const actor = await requirePermission('settings.manage');
  const doctors = await listDoctorsWithSittings(await getDb(), actor);
  return (
    <>
      <PageHeader title="Doctors">
        <AddDoctorButton />
      </PageHeader>
      <DataTable
        caption="Doctors"
        columns={COLUMNS}
        rows={doctors.toSorted((a, b) => Number(b.isActive) - Number(a.isActive))}
        rowKey={({ id }) => id}
        empty={
          <EmptyState title="No doctors yet">
            Add the first doctor, then the days and times of the sittings.
          </EmptyState>
        }
      />
    </>
  );
}

/** Days with the same hours on one line: "Mon, Wed 10:00 am to 1:00 pm". */
function Sittings({ sittings }: { sittings: Sitting[] }) {
  if (sittings.length === 0) return <StatusBadge tone="warn">No sittings</StatusBadge>;
  const daysByHours = new Map<string, string[]>();
  for (const { weekday, startTime, endTime } of sittings) {
    const hours = `${formatTime(startTime)} to ${formatTime(endTime)}`;
    const day = WEEKDAYS.find(({ value }) => value === weekday)!.short;
    daysByHours.set(hours, [...(daysByHours.get(hours) ?? []), day]);
  }
  return [...daysByHours].map(([hours, days]) => (
    <span key={hours} className="block">
      {days.length === 7 ? 'Every day' : days.join(', ')}{' '}
      <span className="whitespace-nowrap text-quiet">{hours}</span>
    </span>
  ));
}
