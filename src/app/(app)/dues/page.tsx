import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { can } from '@/auth/permissions';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { Split } from '@/components/split';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { getBill } from '@/services/bills';
import { dues } from '@/services/patient-history';
import { BillPane } from '../bills/bill-pane';
import { findChosen } from '../opd/find-chosen';
import { CsvLink } from '../reports/report-links';

export const metadata: Metadata = { title: 'Pending payments' };

type Props = { searchParams: Promise<{ bill?: string | string[] }> };

export default async function DuesPage({ searchParams }: Props) {
  const actor = await requirePermission('dues.read');
  const params = await searchParams;
  const db = await getDb();
  const bills = await dues(db, actor);
  // Not looked for in the list: once it is paid in the pane, it has left the list.
  const chosen = await findChosen(params.bill, (id) => getBill(db, actor, id));
  const duePaise = bills.reduce((sum, bill) => sum + bill.balancePaise, 0);
  const mayTakeAll = bills.every(({ type }) => can(actor, `payment.take.${type}`));
  return (
    <Page
      title="Pending payments"
      subtitle={
        bills.length > 0 &&
        `${formatINR(duePaise)} due on ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'}, oldest first`
      }
      actions={bills.length > 0 && <CsvLink href="/reports/dues/csv" />}
      flush
    >
      <Split
        mode="sheet"
        listHref="/dues"
        hint={
          bills.length === 0
            ? ''
            : mayTakeAll
              ? 'Choose a bill to take its payment here.'
              : 'Choose a bill to see it here.'
        }
        pane={
          chosen && (
            <section key={chosen.bill.id} aria-label={`Bill ${chosen.bill.billNo}`}>
              <BillPane
                actor={actor}
                view={chosen}
                about={<p>Billed on {formatDay(istDate(chosen.bill.createdAt))}</p>}
              />
            </section>
          )
        }
      >
        <DataTable
          caption="Bills with a balance"
          rows={bills}
          rowKey={(bill) => bill.id}
          rowHref={(bill) => `/dues?bill=${bill.id}`}
          isCurrent={(bill) => bill.id === chosen?.bill.id}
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
                  {bill.patientName}
                  <div className="text-small font-normal text-quiet tabular-nums">
                    {[bill.uhid, bill.phone].filter(Boolean).join(', ')}
                  </div>
                </>
              ),
            },
            {
              header: 'Bill',
              cell: (bill) => (
                <span className="whitespace-nowrap tabular-nums">{bill.billNo}</span>
              ),
            },
            {
              header: 'Date',
              cell: (bill) => (
                <span className="whitespace-nowrap tabular-nums">
                  {formatDay(istDate(bill.createdAt))}
                </span>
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
          ]}
        />
      </Split>
    </Page>
  );
}
