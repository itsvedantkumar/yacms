import Link from 'next/link';
import { linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { formatClock } from '@/components/format';
import { Icon } from '@/components/icon';
import { PaymentModeCell } from '@/components/payments/payment-mode-cell';
import { formatINR } from '@/domain/money';
import type { DayEnd } from '@/services/reports';

type Payment = DayEnd['payments'][number];

/** Every payment and refund of the day, to find the one that makes the cash not match. */
export function PaymentList({ report, isOwner }: { report: DayEnd; isOwner: boolean }) {
  return (
    <details
      id="payments"
      data-card
      data-flush
      className="group card break-inside-avoid unfold-on-paper print:mt-5"
    >
      <summary className="card-head cursor-pointer rounded-card border-line -outline-offset-2 marker:hidden group-open:rounded-b-none group-open:border-b hover:text-accent-dark print:border-0">
        <h2>All payments and refunds ({report.payments.length})</h2>
        <span className="text-quiet group-open:rotate-90 print:hidden">
          <Icon name="chevron" />
        </span>
      </summary>
      <DataTable
        caption="All payments and refunds of this day"
        rows={report.payments}
        rowKey={(payment) => payment.id}
        empty={null}
        columns={[
          {
            header: 'Receipt',
            cell: (payment) => (
              <div className="whitespace-nowrap">
                <Link href={`/payments/${payment.id}/print`} className={linkClass}>
                  {payment.receiptNo}
                </Link>
                {/* Not in a column of its own, so that all of it fits on A5. */}
                <div className="text-small font-normal text-quiet">
                  {formatClock(payment.createdAt)}
                </div>
              </div>
            ),
            total: 'Total',
          },
          {
            header: 'Patient',
            cell: (payment) => (
              <>
                {payment.patientName}
                <div className="text-small whitespace-nowrap">
                  <PaidFor payment={payment} />
                </div>
              </>
            ),
          },
          {
            header: 'Mode',
            cell: (payment) => <PaymentModeCell payment={payment} mayCorrect={isOwner} />,
          },
          ...(isOwner
            ? [{ header: 'Taken by', cell: (payment: Payment) => payment.byName }]
            : []),
          {
            header: 'Amount',
            isNumber: true,
            cell: (payment) => formatINR(payment.amountPaise),
            total: formatINR(report.totals.totalPaise),
          },
        ]}
      />
    </details>
  );
}

function PaidFor({
  payment: { billId, billNo, admissionId, ipNo },
}: {
  payment: Payment;
}) {
  return billId === null ? (
    <Link href={`/ipd/${admissionId}`} className={linkClass}>
      Deposit, {ipNo}
    </Link>
  ) : (
    <Link href={`/bills/${billId}`} className={linkClass}>
      {billNo}
    </Link>
  );
}
