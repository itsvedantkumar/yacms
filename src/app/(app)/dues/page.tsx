import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { linkButtonClass, LinkButton, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { PageHeader } from '@/components/page-header';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { dues } from '@/services/patient-history';

export const metadata: Metadata = { title: 'Pending payments' };

export default async function DuesPage() {
  const actor = await requirePermission('dues.read');
  const bills = await dues(await getDb(), actor);
  const duePaise = bills.reduce((sum, bill) => sum + bill.balancePaise, 0);
  return (
    <>
      <PageHeader
        title="Pending payments"
        subtitle={
          bills.length > 0 &&
          `${formatINR(duePaise)} due on ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'}, oldest first`
        }
      >
        {bills.length > 0 && (
          <a href="/reports/dues/csv" download className={linkButtonClass}>
            Download CSV
          </a>
        )}
      </PageHeader>
      <DataTable
        caption="Bills with a balance"
        rows={bills}
        rowKey={(bill) => bill.id}
        empty={
          <EmptyState title="Nothing is pending">
            Every bill is paid. A bill with a balance is listed here until it is paid.
          </EmptyState>
        }
        columns={[
          {
            header: 'Patient',
            cell: (bill) => (
              <>
                <Link href={`/patients/${bill.patientId}`} className={linkClass}>
                  {bill.patientName}
                </Link>
                <div className="text-small font-normal text-quiet tabular-nums">
                  {[bill.uhid, bill.phone].filter(Boolean).join(', ')}
                </div>
              </>
            ),
          },
          {
            header: 'Bill',
            cell: (bill) => (
              <>
                <Link
                  href={`/bills/${bill.id}`}
                  className={`${linkClass} whitespace-nowrap`}
                >
                  {bill.billNo}
                </Link>
                <div className="text-small text-quiet">
                  {formatDay(istDate(bill.createdAt))}
                </div>
              </>
            ),
          },
          {
            header: 'Balance',
            isNumber: true,
            cell: (bill) => (
              <>
                <span className="font-semibold">{formatINR(bill.balancePaise)}</span>
                {bill.paidPaise > 0 && (
                  <div className="text-small text-quiet">
                    of {formatINR(bill.totalPaise)}
                  </div>
                )}
              </>
            ),
          },
          {
            header: 'Payment',
            cell: (bill) => (
              <LinkButton
                href={`/bills/${bill.id}?pay=1`}
                aria-label={`Take payment, bill ${bill.billNo}`}
                className="min-h-11 py-2 whitespace-nowrap"
              >
                Take payment
              </LinkButton>
            ),
          },
        ]}
      />
    </>
  );
}
