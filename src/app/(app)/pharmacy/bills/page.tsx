import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { DataTable } from '@/components/data-table';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { formatDateTime } from '@/components/format';
import { Page } from '@/components/page';
import { BillStatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { listBills } from '@/services/bills';
import { PharmacyLinks, saleButton } from '../pharmacy-links';

export const metadata: Metadata = { title: 'Pharmacy bills' };

const LIMIT = 200;
const DAYS = 7;

/** So that the last seven days are shown, today included. */
function firstDay(): string {
  return istDate(new Date(Date.now() - (DAYS - 1) * 24 * 60 * 60 * 1000));
}

type Props = { searchParams: Promise<{ from?: string; to?: string }> };

export default async function PharmacyBillsPage({ searchParams }: Props) {
  const actor = await requirePermission('bill.read.pharmacy');
  const params = await searchParams;
  const from = dayParam(params.from, firstDay());
  const to = dayParam(params.to);
  const bills = await listBills(await getDb(), actor, {
    type: 'pharmacy',
    fromDate: from,
    toDate: to,
    limit: LIMIT,
  });
  return (
    <Page
      title="Pharmacy bills"
      tabs={<PharmacyLinks actor={actor} />}
      filters={<DateFilter action="/pharmacy/bills" from={from} to={to} />}
      actions={saleButton(actor)}
    >
      <DataTable
        caption="Pharmacy bills, newest first"
        rows={bills}
        rowKey={(bill) => bill.id}
        rowHref={(bill) => `/bills/${bill.id}`}
        isStruck={(bill) => bill.status === 'cancelled'}
        empty={
          <EmptyState title="No pharmacy bills on these days">
            Choose other days above.
          </EmptyState>
        }
        columns={[
          {
            header: 'Bill',
            cell: (bill) => (
              <div className="whitespace-nowrap">
                {bill.billNo}
                <div className="text-small font-normal text-quiet">
                  {formatDateTime(bill.createdAt)}
                </div>
              </div>
            ),
          },
          {
            header: 'Patient',
            cell: (bill) => (
              <>
                {bill.patientName}
                <div className="text-small text-quiet">{bill.uhid}</div>
              </>
            ),
          },
          { header: 'Status', cell: (bill) => <BillStatusBadge bill={bill} /> },
          {
            header: 'Total',
            isNumber: true,
            cell: (bill) => formatINR(bill.totalPaise),
          },
          {
            header: 'Balance',
            isNumber: true,
            cell: (bill) => formatINR(bill.balancePaise),
          },
        ]}
      />
      {bills.length === LIMIT && (
        <p className="text-quiet">
          These are the latest {LIMIT} bills. Choose fewer days to see the others.
        </p>
      )}
    </Page>
  );
}
