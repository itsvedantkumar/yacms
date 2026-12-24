import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { idParam, requirePermission } from '@/auth/page-access';
import { dayParam } from '@/components/date-filter';
import { PrintPage } from '@/components/print-page';
import { getDb } from '@/db/client';
import { listOpd } from '@/services/appointments';
import { opdHref } from '../../../opd-href';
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
    .flatMap(({ id, name, sittings }) =>
      sittings.map((sitting) => ({ doctor: id, name, sitting }))
    )
    .find(({ sitting }) => sitting.id === sittingId);
  if (!found) notFound();
  return (
    <PrintPage
      title="OPD list"
      back={{ href: opdHref({ date, doctor: found.doctor }), label: 'Back to OPD' }}
    >
      <SittingList doctorName={found.name} date={date} sitting={found.sitting} />
    </PrintPage>
  );
}
