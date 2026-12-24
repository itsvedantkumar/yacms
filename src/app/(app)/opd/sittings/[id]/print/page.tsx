import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { idParam, requirePermission } from '@/auth/page-access';
import { dayParam } from '@/components/date-filter';
import { PrintPage } from '@/components/print-page';
import { getDb } from '@/db/client';
import { listOpd } from '@/services/appointments';
import { SittingList } from './sitting-list';

export const metadata: Metadata = { title: 'OPD list' };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string }>;
};

export default async function SittingPrintPage({ params, searchParams }: Props) {
  const actor = await requirePermission('appointment.manage');
  const sittingId = idParam((await params).id);
  const date = dayParam((await searchParams).date);
  const doctors = await listOpd(await getDb(), actor, { date });
  const found = doctors
    .flatMap(({ name, sittings }) => sittings.map((sitting) => ({ name, sitting })))
    .find(({ sitting }) => sitting.id === sittingId);
  if (!found) notFound();
  return (
    <PrintPage
      title="OPD list"
      back={{ href: `/opd?date=${date}`, label: 'Back to OPD' }}
    >
      <SittingList doctorName={found.name} date={date} sitting={found.sitting} />
    </PrintPage>
  );
}
