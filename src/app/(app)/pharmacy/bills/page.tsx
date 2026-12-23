import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { can } from '@/auth/permissions';
import { LinkButton, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { formatDateTime } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { BillStatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { listBills } from '@/services/bills';
import { PharmacyLinks } from '../pharmacy-links';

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
    <>
      <PharmacyLinks actor={actor} />
      <PageHeader title="Pharmacy bills">
        {can(actor, 'bill.create.pharmacy') && (
          <LinkButton href="/pharmacy/sale/new" variant="primary">
            New sale
          </LinkButton>
        )}
      </PageHeader>
      <DateFilter action="/pharmacy/bills" from={from} to={to} />
      <DataTable
        caption="Pharmacy bills, newest first"
        rows={bills}
        rowKey={(bill) => bill.id}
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
                <Link href={`/bills/${bill.id}`} className={linkClass}>
                  {bill.billNo}
                </Link>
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
        <p className="mt-3 text-quiet">
          These are the latest {LIMIT} bills. Choose fewer days to see the others.
        </p>
      )}
    </>
  );
}
