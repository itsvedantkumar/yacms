import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { PersonCell } from '@/components/avatar';
import { DataTable } from '@/components/data-table';
import { DateFilter } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { Page } from '@/components/page';
import { PrintButton } from '@/components/print-button';
import { PrintHead } from '@/components/print-page';
import { getDb } from '@/db/client';
import { formatINR } from '@/domain/money';
import { getClinicName } from '@/services/clinic-name';
import { doctorWise } from '@/services/reports';
import { daysParam, formatDays, monthDays } from '../days';
import { backToReports, CsvLink, QuickDays } from '../report-links';

export const metadata: Metadata = { title: "Doctors' share" };

type Props = {
  searchParams: Promise<{ from?: string | string[]; to?: string | string[] }>;
};

export default async function DoctorsReportPage({ searchParams }: Props) {
  const actor = await requirePermission('report.all');
  const days = daysParam(await searchParams);
  const db = await getDb();
  const { doctors, totals } = await doctorWise(db, actor, days);
  const addressOf = ({ from, to }: typeof days) =>
    `/reports/doctors?from=${from}&to=${to}`;
  return (
    <Page
      title="Doctors' share"
      subtitle={formatDays(days)}
      back={backToReports}
      filters={
        <QuickDays
          current={addressOf(days)}
          choices={[
            { href: addressOf(monthDays('this')), label: 'This month' },
            { href: addressOf(monthDays('last')), label: 'Last month' },
          ]}
        >
          <DateFilter action="/reports/doctors" {...days} />
        </QuickDays>
      }
      actions={
        <>
          <PrintButton />
          <CsvLink href={`/reports/doctors/csv?from=${days.from}&to=${days.to}`} />
        </>
      }
    >
      <PrintHead name={await getClinicName(db)} />
      <DataTable
        caption="Amount billed and shares by doctor"
        rows={doctors}
        rowKey={(row) => row.doctorId}
        empty={
          <EmptyState title="Nothing billed for a doctor in these days">
            Choose other days above.
          </EmptyState>
        }
        columns={[
          {
            header: 'Doctor',
            cell: (row) => <PersonCell id={row.doctorId} name={row.name} />,
            total: 'Total',
          },
          {
            header: 'Items',
            isNumber: true,
            cell: (row) => row.count,
            total: totals.count,
          },
          {
            header: 'Billed',
            isNumber: true,
            cell: (row) => formatINR(row.amountPaise),
            total: formatINR(totals.amountPaise),
          },
          {
            header: "Doctor's share",
            isNumber: true,
            cell: (row) => (
              <span className="font-semibold">{formatINR(row.doctorPaise)}</span>
            ),
            total: formatINR(totals.doctorPaise),
          },
          {
            header: "Clinic's share",
            isNumber: true,
            cell: (row) => formatINR(row.clinicPaise),
            total: formatINR(totals.clinicPaise),
          },
        ]}
      />
      <p className="max-w-form text-small text-quiet">
        This counts all billed work, paid or not, after discount. Cancelled bills are left
        out. Each bill keeps the share that was set when it was made.
      </p>
    </Page>
  );
}
