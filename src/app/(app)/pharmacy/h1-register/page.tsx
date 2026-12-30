import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { DataTable } from '@/components/data-table';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { PrintButton } from '@/components/print-button';
import { PrintHead } from '@/components/print-page';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { countUnits } from '@/domain/stock';
import { loadSeller } from '@/services/bills';
import { getPublicClinicName } from '@/services/clinic-name';
import { h1Register } from '@/services/stock';
import { PharmacyLinks } from '../pharmacy-links';

export const metadata: Metadata = { title: 'Schedule H1 register' };

type Props = { searchParams: Promise<{ from?: string; to?: string }> };

export default async function H1RegisterPage({ searchParams }: Props) {
  const actor = await requirePermission('report.h1');
  const params = await searchParams;
  const from = dayParam(params.from, `${istDate().slice(0, 7)}-01`);
  const to = dayParam(params.to);
  const db = await getDb();
  const sales = await h1Register(db, actor, { fromDate: from, toDate: to });
  const pharmacy = await loadSeller(db, { type: 'pharmacy', sellerGstin: null });
  const clinicName = await getPublicClinicName();
  return (
    <Page
      title="Schedule H1 register"
      // On the screen the days stand in the boxes below.
      subtitle={
        <span className="hidden print:inline">
          {formatDay(from)} to {formatDay(to)}
        </span>
      }
      tabs={<PharmacyLinks actor={actor} />}
      filters={<DateFilter action="/pharmacy/h1-register" from={from} to={to} />}
      actions={sales.length > 0 && <PrintButton />}
    >
      <PrintHead
        name={pharmacy.name}
        details={[
          // Where the doctors "at this clinic" are.
          [clinicName !== pharmacy.name && clinicName, pharmacy.address]
            .filter(Boolean)
            .join(', '),
          pharmacy.drugLicenceNo && `Drug licence no. ${pharmacy.drugLicenceNo}`,
        ]}
      />
      <DataTable
        caption="Schedule H1 medicines sold, oldest first"
        rows={sales}
        rowKey={(sale) => sale.id}
        rowHref={(sale) => `/bills/${sale.billId}`}
        isStruck={(sale) => sale.isCancelled}
        empty={
          <EmptyState title="No Schedule H1 medicine was sold on these days">
            Sales of these medicines are listed here by themselves.
          </EmptyState>
        }
        columns={[
          {
            // Two facts in some columns, so that all of it fits on a tablet and on A4.
            header: 'Bill',
            cell: (sale) => (
              <div className="whitespace-nowrap">
                {sale.billNo}
                <div className="text-small font-normal text-quiet">
                  {formatDay(istDate(sale.soldAt))}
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
          {
            header: 'Prescribed by',
            cell: (sale) => (
              <>
                {sale.prescriber}
                {sale.isClinicDoctor && (
                  <div className="text-small whitespace-nowrap text-quiet">
                    at this clinic
                  </div>
                )}
              </>
            ),
          },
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
    </Page>
  );
}
