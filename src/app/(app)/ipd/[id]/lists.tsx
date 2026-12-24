import { DataTable } from '@/components/data-table';
import { BILL_TYPE_LABELS, formatDateTime, MODE_LABELS } from '@/components/format';
import { formatINR } from '@/domain/money';
import type { AdmissionView } from '@/services/admissions';

export function AccountBills({ bills }: { bills: AdmissionView['accountBills'] }) {
  if (bills.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3">Pharmacy and lab bills on this account</h2>
      <DataTable
        caption="Pharmacy and lab bills on this account"
        rows={bills}
        rowKey={(bill) => bill.id}
        rowHref={(bill) => `/bills/${bill.id}`}
        empty={null}
        columns={[
          {
            header: 'Bill',
            cell: (bill) => <span className="whitespace-nowrap">{bill.billNo}</span>,
          },
          { header: 'Type', cell: (bill) => BILL_TYPE_LABELS[bill.type] },
          { header: 'Date', cell: (bill) => formatDateTime(bill.createdAt) },
          {
            header: 'Amount',
            isNumber: true,
            cell: (bill) => formatINR(bill.totalPaise),
          },
        ]}
      />
    </section>
  );
}

export function Payments({ payments }: { payments: AdmissionView['payments'] }) {
  if (payments.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3">Deposits and payments</h2>
      <DataTable
        caption="Deposits and payments"
        rows={payments}
        rowKey={(payment) => payment.id}
        rowHref={(payment) => `/payments/${payment.id}/print`}
        empty={null}
        columns={[
          {
            header: 'Receipt',
            cell: (payment) => (
              <span className="whitespace-nowrap">{payment.receiptNo}</span>
            ),
          },
          {
            header: 'Mode',
            cell: ({ kind, mode }) =>
              kind === 'refund' ? `Refund, ${MODE_LABELS[mode]}` : MODE_LABELS[mode],
          },
          { header: 'Date', cell: (payment) => formatDateTime(payment.createdAt) },
          {
            header: 'Amount',
            isNumber: true,
            cell: ({ kind, amountPaise }) =>
              formatINR(kind === 'refund' ? -amountPaise : amountPaise),
          },
        ]}
      />
    </section>
  );
}
