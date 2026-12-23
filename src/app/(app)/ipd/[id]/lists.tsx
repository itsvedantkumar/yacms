import Link from 'next/link';
import { linkClass } from '@/components/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type Column, DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import {
  BILL_TYPE_LABELS,
  formatDateTime,
  formatDay,
  MODE_LABELS,
} from '@/components/format';
import { formatINR } from '@/domain/money';
import type { AdmissionView } from '@/services/admissions';
import { removeThisCharge } from './actions';

type Charge = AdmissionView['charges'][number];

/** Latest first, so that a new charge appears right under the form. */
export function Charges({ view: { admission, charges } }: { view: AdmissionView }) {
  const isOpen = admission.status === 'admitted';
  const columns: Column<Charge>[] = [
    {
      header: 'Charge',
      cell: (charge) => (
        <>
          {charge.description}
          <div className="text-small font-normal text-quiet">
            {formatDay(charge.chargedOn)}
            {charge.qty > 1 && `, ${charge.qty} × ${formatINR(charge.unitPricePaise)}`}
          </div>
          {charge.removedAt && (
            // A block of its own is not struck through.
            <div className="inline-block text-small font-normal">
              Removed by {charge.removedByName}: {charge.removeReason}
            </div>
          )}
        </>
      ),
    },
    {
      header: 'Amount',
      isNumber: true,
      cell: (charge) => formatINR(charge.amountPaise),
    },
  ];
  if (isOpen) {
    columns.push({
      header: '',
      isNumber: true,
      cell: (charge) => charge.removedAt === null && <RemoveButton charge={charge} />,
    });
  }
  return (
    <section>
      <h2 className="mb-3">Charges</h2>
      <DataTable
        caption="Charges"
        rows={[...charges].reverse()}
        rowKey={(charge) => charge.id}
        isStruck={(charge) => charge.removedAt !== null}
        columns={columns}
        empty={
          <EmptyState title={isOpen ? 'No charges yet' : 'No charges'}>
            {isOpen && 'Choose a service above to add the first one.'}
          </EmptyState>
        }
      />
    </section>
  );
}

/** Looks like a link, because there is one in every row. */
function RemoveButton({ charge }: { charge: Charge }) {
  return (
    <ConfirmDialog
      trigger="Remove"
      triggerClassName="-my-2.5 min-h-11! border-transparent! bg-transparent! px-0! underline decoration-1 underline-offset-[3px]"
      title="Remove this charge?"
      confirmLabel="Remove charge"
      action={removeThisCharge}
      input={{ chargeId: charge.id }}
      withReason
    >
      <p>
        {charge.description}, {formatINR(charge.amountPaise)}. It stays in the list,
        struck through, and is not billed.
      </p>
    </ConfirmDialog>
  );
}

export function AccountBills({ bills }: { bills: AdmissionView['accountBills'] }) {
  if (bills.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3">Pharmacy and lab bills on this account</h2>
      <DataTable
        caption="Pharmacy and lab bills on this account"
        rows={bills}
        rowKey={(bill) => bill.id}
        empty={null}
        columns={[
          {
            header: 'Bill',
            cell: (bill) => (
              <>
                <Link href={`/bills/${bill.id}`} className={linkClass}>
                  {bill.billNo}
                </Link>
                <div className="text-small font-normal text-quiet">
                  {BILL_TYPE_LABELS[bill.type]}, {formatDateTime(bill.createdAt)}
                </div>
              </>
            ),
          },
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
        empty={null}
        columns={[
          {
            header: 'Receipt',
            cell: (payment) => (
              <>
                <Link href={`/payments/${payment.id}/print`} className={linkClass}>
                  {payment.receiptNo}
                </Link>
                <div className="text-small font-normal text-quiet">
                  {formatDateTime(payment.createdAt)}
                </div>
              </>
            ),
          },
          {
            header: 'Mode',
            cell: ({ kind, mode }) =>
              kind === 'refund' ? `Refund, ${MODE_LABELS[mode]}` : MODE_LABELS[mode],
          },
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
