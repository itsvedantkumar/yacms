import Link from 'next/link';
import { linkClass } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { formatClock } from '@/components/format';
import { PaymentModeCell } from '@/components/payments/payment-mode-cell';
import { formatINR } from '@/domain/money';
import type { DayEnd } from '@/services/reports';

type Payment = DayEnd['payments'][number];

/** Every payment and refund of the day, to find the one that makes the cash not match. */
export function PaymentList({ report, isOwner }: { report: DayEnd; isOwner: boolean }) {
  return (
    <details
      id="payments"
      // On paper it is always open.
      className="scroll-mt-20 print:details-content:[content-visibility:visible]"
    >
      <summary className="min-h-11 cursor-pointer py-2.5">
        <h2 className="inline">All payments and refunds ({report.payments.length})</h2>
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
              <Link
                href={`/payments/${payment.id}/print`}
                className={`${linkClass} whitespace-nowrap`}
              >
                {payment.receiptNo}
              </Link>
            ),
            total: 'Total',
          },
          { header: 'Time', cell: (payment) => formatClock(payment.createdAt) },
          {
            header: 'Patient',
            cell: (payment) => (
              <>
                {payment.patientName}
                <div className="text-small">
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
