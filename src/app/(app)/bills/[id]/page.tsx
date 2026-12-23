import type { Metadata } from 'next';
import Link from 'next/link';
import { type Actor, can } from '@/auth/permissions';
import { idParam, orNotFound } from '@/auth/page-access';
import { requireUser } from '@/auth/session';
import { doctorFact, itemDetail } from '@/components/bill-document';
import { BillSummary } from '@/components/bill-summary';
import { LinkButton, linkClass } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { BILL_TYPE_LABELS, formatDateTime, MODE_CHOICES } from '@/components/format';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { Panel } from '@/components/panel';
import { PatientLines } from '@/components/patients/patient-hit';
import { RefundButton, TakePaymentButton } from '@/components/payments/money-dialogs';
import { PaymentModeCell } from '@/components/payments/payment-mode-cell';
import { BillStatusBadge } from '@/components/status-badge';
import { getDb } from '@/db/client';
import { formatINR } from '@/domain/money';
import { type BillView, getBill } from '@/services/bills';
import { cancelThisBill } from './actions';
import { ShareButtons } from './share-buttons';

export const metadata: Metadata = { title: 'Bill' };

type Props = {
  params: Promise<{ id: string }>;
  /** `?pay=1` opens "Take payment", for a link from a list of unpaid bills. */
  searchParams: Promise<{ pay?: string | string[] }>;
};

/** The next patient. An IPD bill has none: it starts from the admission. */
const NEXT_JOBS = {
  opd: { href: '/opd/new', label: 'New OPD visit' },
  pharmacy: { href: '/pharmacy/sale/new', label: 'New sale' },
  lab: { href: '/lab/bill/new', label: 'New lab bill' },
  ipd: null,
};

export default async function BillPage({ params, searchParams }: Props) {
  const actor = await requireUser();
  const billId = idParam((await params).id);
  const view = await orNotFound(getBill(await getDb(), actor, billId));
  const { bill } = view;
  const { pay } = await searchParams;
  const next = can(actor, `bill.create.${bill.type}`) ? NEXT_JOBS[bill.type] : null;
  return (
    <>
      <PageHeader
        title={`Bill ${bill.billNo}`}
        badge={<BillStatusBadge bill={bill} />}
        subtitle={`${BILL_TYPE_LABELS[bill.type]}, ${formatDateTime(bill.createdAt)}, by ${view.createdByName}`}
      >
        {next && <LinkButton href={next.href}>{next.label}</LinkButton>}
      </PageHeader>
      <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Money view={view} actor={actor} isPaying={pay === '1'} />
        <div className="grid min-w-0 gap-4 md:gap-5 lg:order-first">
          <About view={view} />
          <Items items={view.items} />
          <Payments payments={view.payments} mayCorrect={can(actor, 'money.reverse')} />
        </div>
      </div>
    </>
  );
}

/** What is owed, and everything that can be done with the bill. */
function Money({
  view,
  actor,
  isPaying,
}: {
  view: BillView;
  actor: Actor;
  isPaying: boolean;
}) {
  const { bill, patient } = view;
  const isOpen = bill.status === 'issued' && !bill.onIpdAccount;
  const mayReverse = can(actor, 'money.reverse');
  const canPay = isOpen && bill.balancePaise > 0;
  return (
    <Panel className="space-y-5">
      <div className="space-y-3">
        <BillSummary bill={bill} />
        {isOpen && (
          <div className="grid gap-1 border-t border-line pt-3 tabular-nums">
            <p className="flex justify-between gap-4">
              <span className="text-quiet">Paid</span>{' '}
              <span>{formatINR(bill.paidPaise)}</span>
            </p>
            <p className="flex justify-between gap-4 text-[19px]/7 font-[650]">
              <span>{bill.balancePaise < 0 ? 'Refund due' : 'Balance due'}</span>
              <span>{formatINR(Math.abs(bill.balancePaise))}</span>
            </p>
          </div>
        )}
        {bill.discountReason && (
          <p className="text-small text-quiet">Discount reason: {bill.discountReason}</p>
        )}
      </div>
      <BillNotice view={view} mayReverse={mayReverse} />
      <div className="grid gap-2">
        {canPay && (
          <TakePaymentButton
            target={{ billId: bill.id }}
            duePaise={bill.balancePaise}
            startsOpen={isPaying}
          />
        )}
        <LinkButton
          href={`/bills/${bill.id}/print`}
          variant={canPay ? 'secondary' : 'primary'}
        >
          Print
        </LinkButton>
        <ShareButtons billId={bill.id} hasPhone={patient.phone !== null} />
      </div>
      {mayReverse && <OwnerButtons bill={bill} />}
    </Panel>
  );
}

function BillNotice({ view, mayReverse }: { view: BillView; mayReverse: boolean }) {
  const { bill, ipNo } = view;
  if (bill.status === 'cancelled') {
    return (
      <Notice>
        Cancelled on {formatDateTime(bill.cancelledAt!)}. Reason: {bill.cancelReason}
      </Notice>
    );
  }
  if (bill.settledInBillId !== null) {
    return (
      <Notice>
        This bill is part of the{' '}
        <Link href={`/bills/${bill.settledInBillId}`} className={linkClass}>
          IPD final bill
        </Link>
        . To cancel it, cancel the final bill first.
      </Notice>
    );
  }
  if (bill.onIpdAccount) {
    return <Notice>On IPD account {ipNo}. It is paid at discharge.</Notice>;
  }
  if (bill.balancePaise < 0 && !mayReverse) {
    return <Notice>Only the owner can give the money back.</Notice>;
  }
  return null;
}

/** Nothing is ever deleted: money goes back as a refund, a bill is marked cancelled. */
function OwnerButtons({ bill }: Pick<BillView, 'bill'>) {
  if (bill.status === 'cancelled' || bill.settledInBillId !== null) return null;
  const isFinal = bill.type === 'ipd';
  const willRefund = !isFinal && bill.paidPaise > 0;
  return (
    <div className="grid gap-2 border-t border-line pt-5">
      {bill.paidPaise > 0 && (
        <RefundButton
          target={{ billId: bill.id }}
          maxPaise={bill.paidPaise}
          suggestedPaise={bill.balancePaise < 0 ? -bill.balancePaise : bill.paidPaise}
        />
      )}
      <ConfirmDialog
        trigger="Cancel bill"
        title={`Cancel bill ${bill.billNo}?`}
        confirmLabel="Cancel this bill"
        action={cancelThisBill}
        input={{ billId: bill.id }}
        withReason
      >
        <p>{CANCEL_EFFECT[bill.type]} This cannot be undone.</p>
        {willRefund && (
          <ChoiceCards
            name="refundMode"
            legend={`Give back ${formatINR(bill.paidPaise)} by`}
            choices={MODE_CHOICES}
            defaultValue="cash"
            columns={2}
          />
        )}
      </ConfirmDialog>
    </div>
  );
}

const CANCEL_EFFECT = {
  opd: 'The bill keeps its number and is marked as cancelled.',
  lab: 'The bill keeps its number and is marked as cancelled.',
  pharmacy: 'The bill is marked as cancelled and the medicines go back into stock.',
  ipd: 'The patient is admitted again and the payments become deposits.',
};

function About({ view }: { view: BillView }) {
  const { patient, tokenNo } = view;
  const token = tokenNo === null ? null : { label: 'Token', value: tokenNo };
  const facts = [doctorFact(view), token].filter((fact) => fact !== null);
  return (
    <Panel className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
      <Link href={`/patients/${patient.id}`} className="group min-w-0">
        <div className="text-small text-quiet">Patient</div>
        <div className="group-hover:text-accent group-hover:underline">
          <PatientLines patient={patient} />
        </div>
      </Link>
      <dl className="flex flex-wrap gap-x-10 gap-y-2">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-small text-quiet">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function Items({ items }: Pick<BillView, 'items'>) {
  return (
    <DataTable
      caption="Items on this bill"
      rows={items}
      rowKey={(item) => item.id}
      empty={null}
      columns={[
        {
          header: 'Item',
          cell: (item) => (
            <>
              {item.linkedBillId === null ? (
                item.description
              ) : (
                <Link href={`/bills/${item.linkedBillId}`} className={linkClass}>
                  {item.description}
                </Link>
              )}
              <div className="text-small font-normal text-quiet">{itemDetail(item)}</div>
            </>
          ),
        },
        { header: 'Quantity', isNumber: true, cell: (item) => item.qty },
        {
          header: 'Rate',
          isNumber: true,
          cell: (item) => formatINR(item.unitPricePaise),
        },
        { header: 'Amount', isNumber: true, cell: (item) => formatINR(item.grossPaise) },
      ]}
    />
  );
}

function Payments({
  payments,
  mayCorrect,
}: Pick<BillView, 'payments'> & { mayCorrect: boolean }) {
  return (
    <section>
      <h2 className="mb-3">Payments</h2>
      <DataTable
        caption="Payments and refunds on this bill"
        rows={payments}
        rowKey={(payment) => payment.id}
        empty={<EmptyState title="No payments" />}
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
          },
          { header: 'Date', cell: (payment) => formatDateTime(payment.createdAt) },
          {
            header: 'Mode',
            cell: (payment) => (
              <PaymentModeCell payment={payment} mayCorrect={mayCorrect} />
            ),
          },
          { header: 'Taken by', cell: (payment) => payment.receivedByName },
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
