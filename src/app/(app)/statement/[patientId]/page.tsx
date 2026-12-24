import type { Metadata } from 'next';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { DateFilter, dayParam } from '@/components/date-filter';
import { PrintPage } from '@/components/print-page';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { statement } from '@/services/reports';
import { StatementDocument } from './statement-document';

export const metadata: Metadata = { title: 'Patient statement' };

type Props = {
  params: Promise<{ patientId: string }>;
  searchParams: Promise<{ from?: string | string[]; to?: string | string[] }>;
};

export default async function StatementPage({ params, searchParams }: Props) {
  const actor = await requirePermission('statement.read');
  const patientId = idParam((await params).patientId);
  const query = await searchParams;
  // Without days it is everything since the patient registered.
  const [from, to] = [dayParam(query.from, ''), dayParam(query.to, '')];
  const view = await orNotFound(
    statement(await getDb(), actor, {
      patientId,
      from: from || undefined,
      to: to || undefined,
    })
  );
  const days = { from: from || istDate(view.patient.createdAt), to: to || istDate() };
  return (
    <PrintPage
      title="Patient statement"
      back={{ href: `/patients/${patientId}`, label: 'Back to the patient' }}
      filters={<DateFilter action={`/statement/${patientId}`} {...days} />}
    >
      <StatementDocument view={view} days={days} by={actor.name} />
    </PrintPage>
  );
}
