import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { DataTable } from '@/components/data-table';
import { DateFilter, dayParam } from '@/components/date-filter';
import { EmptyState } from '@/components/empty-state';
import { formatDateTime } from '@/components/format';
import { Notice } from '@/components/notice';
import { Page } from '@/components/page';
import { BillStatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { type BillRow, listBills } from '@/services/bills';
import { LabLinks, labBillButton } from '../lab-links';
import { LabStatusBadge } from '../lab-status-badge';

export const metadata: Metadata = { title: 'Lab bills' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const LIMIT = 200;

export default async function LabBillsPage({ searchParams }: Props) {
  const actor = await requirePermission('bill.read.lab');
  const params = await searchParams;
  const from = dayParam(params.from, weekAgo());
  const to = dayParam(params.to);
  const range = { type: 'lab', fromDate: from, toDate: to, limit: LIMIT } as const;
  const bills = await listBills(await getDb(), actor, range);
  return (
    <Page
      title="Lab bills"
      tabs={<LabLinks actor={actor} />}
      filters={<DateFilter action="/lab/bills" from={from} to={to} />}
      actions={labBillButton(actor)}
    >
      {bills.length === LIMIT && (
        <Notice>Only the newest {LIMIT} bills are shown. Choose fewer days.</Notice>
      )}
      <BillTable bills={bills} />
    </Page>
  );
}

/** Seven days with today: a report is often fetched some days after the bill. */
function weekAgo(): string {
  return istDate(new Date(Date.now() - 6 * 86_400_000));
}

function BillTable({ bills }: { bills: BillRow[] }) {
  return (
    <DataTable
      caption="Lab bills, newest first"
      rows={bills}
      rowKey={(bill) => bill.id}
      rowHref={(bill) => `/bills/${bill.id}`}
      isStruck={(bill) => bill.status === 'cancelled'}
      empty={
        <EmptyState title="No lab bills on these days">
          Choose other days, or search for the patient at the top.
        </EmptyState>
      }
      columns={[
        {
          header: 'Patient',
          cell: (bill) => (
            <>
              {bill.patientName}
              <div className="text-small font-normal text-quiet tabular-nums">
                {bill.uhid}
              </div>
            </>
          ),
        },
        {
          header: 'Bill',
          cell: (bill) => (
            <div className="whitespace-nowrap">
              {bill.billNo}
              <div className="text-small text-quiet">
                {formatDateTime(bill.createdAt)}
              </div>
            </div>
          ),
        },
        {
          header: 'Status',
          // One column: side by side on a wide screen, stacked on a tablet.
          cell: (bill) =>
            bill.status === 'cancelled' ? (
              <BillStatusBadge bill={bill} />
            ) : (
              <div className="flex flex-wrap gap-1 phone:justify-end">
                {bill.labStatus && <LabStatusBadge status={bill.labStatus} />}
                <BillStatusBadge bill={bill} />
              </div>
            ),
        },
        {
          header: 'Total',
          isNumber: true,
          cell: (bill) => formatINR(bill.totalPaise),
        },
      ]}
    />
  );
}
