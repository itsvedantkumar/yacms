import type { Metadata } from 'next';
import Link from 'next/link';
import { requirePermission } from '@/auth/page-access';
import { LinkButton, linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { TakePaymentButton } from '@/components/payments/money-dialogs';
import { Split } from '@/components/split';
import { BillStatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { istDate } from '@/domain/dates';
import { formatINR } from '@/domain/money';
import { type BillView, getBill } from '@/services/bills';
import { dues } from '@/services/patient-history';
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
      flush
    >
      <Split
        mode="sheet"
        listHref="/dues"
        hint={bills.length > 0 ? 'Choose a bill to take its payment here.' : ''}
        pane={chosen && <DuePane key={chosen.bill.id} view={chosen} />}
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

/** One bill, with a way to pay it. */
function DuePane({ view: { bill, patient } }: { view: BillView }) {
  const canPay = bill.status === 'issued' && !bill.onIpdAccount && bill.balancePaise > 0;
  return (
    <section aria-label={`Bill ${bill.billNo}`} className="space-y-5">
      <div className="text-quiet tabular-nums">
        <h2 className="text-title wrap-break-word">
          <Link href={`/patients/${patient.id}`} className={linkClass}>
            {patient.name}
          </Link>
        </h2>
        <p>{[patient.uhid, patient.phone].filter(Boolean).join(', ')}</p>
        <p>
          Bill {bill.billNo}, {formatDay(istDate(bill.createdAt))}
        </p>
      </div>
      <Panel>
        <dl className="grid grid-cols-auto-wide gap-x-4 gap-y-2 tabular-nums *:odd:text-quiet *:even:text-right">
          <dt>Status</dt>
          <dd>
            <BillStatusBadge bill={bill} />
          </dd>
          <dt>Total</dt>
          <dd>{formatINR(bill.totalPaise)}</dd>
          <dt>Paid</dt>
          <dd>{formatINR(bill.paidPaise)}</dd>
          <dt>Balance due</dt>
          <dd className="font-semibold">{formatINR(bill.balancePaise)}</dd>
        </dl>
      </Panel>
      <div className="grid gap-2">
        {canPay && (
          <TakePaymentButton target={{ billId: bill.id }} duePaise={bill.balancePaise} />
        )}
        <LinkButton href={`/bills/${bill.id}`}>Open the bill</LinkButton>
      </div>
    </section>
  );
}
