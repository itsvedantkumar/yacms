import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDateTime } from '@/components/format';
import { Notice } from '@/components/notice';
import { BillStatusBadge } from '@/components/status-badge';
import { formatINR } from '@/domain/money';
import type { BillRow } from '@/services/bills';
import { LabStatusBadge } from '../lab/lab-status-badge';

/** How many bills the page reads for the list. */
export const BILL_LIMIT = 200;

/** The bills of the pharmacy or the lab, which look the same. */
export function BillList({
  type,
  bills,
}: {
  type: 'pharmacy' | 'lab';
  bills: BillRow[];
}) {
  return (
    <>
      {bills.length === BILL_LIMIT && (
        <Notice>Only the newest {BILL_LIMIT} bills are shown. Choose fewer days.</Notice>
      )}
      <DataTable
        caption={`${BILL_TYPE_LABELS[type]} bills, newest first`}
        rows={bills}
        rowKey={(bill) => bill.id}
        rowHref={(bill) => `/bills/${bill.id}`}
        isStruck={(bill) => bill.status === 'cancelled'}
        empty={
          <EmptyState title={`No ${type} bills on these days`}>
            Choose other days, or search for the patient at the top.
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
                <div className="text-small text-quiet tabular-nums">{bill.uhid}</div>
              </>
            ),
          },
          {
            header: 'Status',
            // One column: side by side on a wide screen, stacked on a tablet.
            cell: (bill) => (
              <div className="flex flex-wrap gap-1 phone:justify-end">
                {bill.labStatus && bill.status !== 'cancelled' && (
                  <LabStatusBadge status={bill.labStatus} />
                )}
                <BillStatusBadge bill={bill} />
              </div>
            ),
          },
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
    </>
  );
}
