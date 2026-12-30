import type { Metadata } from 'next';
import { requirePermission } from '@/auth/page-access';
import { can } from '@/auth/permissions';
import { PersonCell } from '@/components/avatar';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { CollectButton } from '@/components/payments/collect-dialog';
import { Split } from '@/components/split';
import { StatusBadge } from '@/components/status-badge';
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
  return (
    <Page
      title="Pending payments"
      subtitle={
        bills.length > 0 &&
        `${formatINR(duePaise)} due on ${bills.length} ${bills.length === 1 ? 'bill' : 'bills'}, oldest first`
      }
      actions={bills.length > 0 && <CsvLink href="/reports/dues/csv" />}
    >
      <Split
        mode="sheet"
        listHref="/dues"
        hint={bills.length === 0 ? '' : 'Choose a bill to see it here.'}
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
              // On a phone the button of the row stands beside the name.
              className: 'phone:pr-26 phone:pb-2',
              cell: (bill) => (
                <PersonCell
                  id={bill.patientId}
                  name={bill.patientName}
                  below={[bill.uhid, bill.phone].filter(Boolean).join(', ')}
                />
              ),
            },
            {
              header: 'Bill',
              cell: (bill) => (
                <div className="whitespace-nowrap tabular-nums">
                  {bill.billNo}
                  <div className="text-small text-quiet">
                    {BILL_TYPE_LABELS[bill.type]}, {formatDay(istDate(bill.createdAt))}
                  </div>
                </div>
              ),
            },
            {
              header: 'Balance',
              isNumber: true,
              cell: (bill) => (
                <>
                  <StatusBadge tone="warn">{formatINR(bill.balancePaise)}</StatusBadge>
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
              isHeaderHidden: true,
              className:
                'text-right phone:absolute phone:top-3 phone:right-gutter print:hidden',
              cell: (bill) =>
                can(actor, `payment.take.${bill.type}`) && (
                  <CollectButton
                    name={bill.patientName}
                    what={{ billId: bill.id, duePaise: bill.balancePaise }}
                    size="little"
                    // On the tint of the open row a soft one would not be seen.
                    variant={bill.id === chosen?.bill.id ? 'secondary' : 'soft'}
                  />
                ),
            },
          ]}
        />
      </Split>
    </Page>
  );
}
