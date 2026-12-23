import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { PrintButton } from '@/components/print-button';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { countUnits } from '@/domain/stock';
import { h1Register } from '@/services/stock';
import { PharmacyLinks } from '../pharmacy-links';

export const metadata: Metadata = { title: 'Schedule H1 register' };

type Props = { searchParams: Promise<{ from?: string; to?: string }> };

export default async function H1RegisterPage({ searchParams }: Props) {
  const actor = await requirePermission('report.h1');
  const params = await searchParams;
  const from = dayParam(params.from, `${istDate().slice(0, 7)}-01`);
  const to = dayParam(params.to);
  const sales = await h1Register(await getDb(), actor, { fromDate: from, toDate: to });
  return (
    <>
      <PharmacyLinks actor={actor} />
      <PageHeader
        title="Schedule H1 register"
        subtitle={`Sales from ${formatDay(from)} to ${formatDay(to)}`}
      >
        {sales.length > 0 && <PrintButton />}
      </PageHeader>
      <DateFilter action="/pharmacy/h1-register" from={from} to={to} />
      <DataTable
        caption="Schedule H1 medicines sold, oldest first"
        rows={sales}
        rowKey={(sale) => sale.id}
        isStruck={(sale) => sale.isCancelled}
        empty={
          <EmptyState title="No Schedule H1 medicine was sold on these days">
            Sales of these medicines are listed here by themselves.
          </EmptyState>
        }
        columns={[
          {
            // Two facts in some columns, so that all of it fits on a tablet and on A4.
            header: 'Date and bill',
            cell: (sale) => (
              <div className="whitespace-nowrap">
                {formatDay(istDate(sale.soldAt))}
                <div className="text-small">
                  <Link href={`/bills/${sale.billId}`} className={linkClass}>
                    {sale.billNo}
                  </Link>
                </div>
              </div>
            ),
          },
          {
            header: 'Patient',
            cell: (sale) => (
              <>
                {sale.patientName}
                <div className="text-small text-quiet">{sale.uhid}</div>
              </>
            ),
          },
          { header: 'Prescribed by', cell: (sale) => sale.prescriber },
          {
            header: 'Medicine',
            cell: (sale) => (
              <>
                {sale.medicine}
                <div className="text-small text-quiet">Batch {sale.batchNo}</div>
              </>
            ),
          },
          {
            header: 'Quantity',
            isNumber: true,
            cell: (sale) => countUnits(sale.qty, sale.unit),
          },
        ]}
      />
    </>
  );
}
