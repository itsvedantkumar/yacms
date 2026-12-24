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
import {
  ageAndSex,
  BILL_TYPE_LABELS,
  formatDateTime,
  MODE_CHOICES,
} from '@/components/format';
import { Notice } from '@/components/notice';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { RefundButton, TakePaymentButton } from '@/components/payments/money-dialogs';
import { PaymentModeCell } from '@/components/payments/payment-mode-cell';
import { Split } from '@/components/split';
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

/** Whoever may read a bill may open these. */
function backLink({ type, admissionId }: BillView['bill']) {
  return {
    opd: { href: '/opd', label: 'Back to OPD' },
    ipd: { href: `/ipd/${admissionId}`, label: 'Back to the stay' },
    pharmacy: { href: '/pharmacy/bills', label: 'Back to pharmacy bills' },
    lab: { href: '/lab/bills', label: 'Back to lab bills' },
  }[type];
}

export default async function BillPage({ params, searchParams }: Props) {
  const actor = await requireUser();
  const billId = idParam((await params).id);
  const view = await orNotFound(getBill(await getDb(), actor, billId));
  const { bill } = view;
  const { pay } = await searchParams;
  return (
    <Page
      title={`Bill ${bill.billNo}`}
      badge={<BillStatusBadge bill={bill} />}
      subtitle={BILL_TYPE_LABELS[bill.type]}
      back={backLink(bill)}
      flush
    >
      <Split
        mode="stack"
        pane={
          // A tablet has room for the payments beside the money.
          <div className="grid items-start gap-5 @3xl/main:grid-cols-2 @5xl/main:grid-cols-1">
            <Money view={view} actor={actor} isPaying={pay === '1'} />
            <Payments payments={view.payments} mayCorrect={can(actor, 'money.reverse')} />
          </div>
        }
      >
        <BillNotice view={view} mayReverse={can(actor, 'money.reverse')} />
        <About view={view} />
        <Items items={view.items} />
      </Split>
    </Page>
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
  const mustRefund = isOpen && bill.balancePaise < 0 && mayReverse;
  return (
    <div className="space-y-5">
      <Panel className="space-y-3">
        <BillSummary bill={bill} />
        {isOpen && (
          <div className="grid gap-1 border-t border-line pt-3 tabular-nums">
            <p className="flex justify-between gap-4">
              <span className="text-quiet">Paid</span>{' '}
              <span>{formatINR(bill.paidPaise)}</span>
            </p>
            <p className="flex justify-between gap-4 text-title font-semibold">
              <span>{bill.balancePaise < 0 ? 'Refund due' : 'Balance due'}</span>
              <span>{formatINR(Math.abs(bill.balancePaise))}</span>
            </p>
          </div>
        )}
        {bill.discountReason && (
          <p className="text-small text-quiet">Discount reason: {bill.discountReason}</p>
        )}
      </Panel>
      <div className="flex flex-wrap gap-2 *:grow print:hidden">
        {canPay && (
          <TakePaymentButton
            target={{ billId: bill.id }}
            duePaise={bill.balancePaise}
            startsOpen={isPaying}
            className="basis-full"
          />
        )}
        {mustRefund && (
          <RefundButton
            target={{ billId: bill.id }}
            maxPaise={bill.paidPaise}
            suggestedPaise={-bill.balancePaise}
            variant="primary"
            className="basis-full"
          />
        )}
        {canPay || mustRefund ? (
          <LinkButton href={`/bills/${bill.id}/print`}>Print</LinkButton>
        ) : (
          <LinkButton
            href={`/bills/${bill.id}/print`}
            variant="primary"
            icon="print"
            className="basis-full"
          >
            Print
          </LinkButton>
        )}
        <ShareButtons billId={bill.id} hasPhone={patient.phone !== null} />
      </div>
      {mayReverse && <OwnerButtons bill={bill} />}
    </div>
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
    <div className="flex flex-wrap gap-2 *:grow print:hidden">
      {bill.paidPaise > 0 && bill.balancePaise >= 0 && (
        <RefundButton target={{ billId: bill.id }} maxPaise={bill.paidPaise} />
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
  const { bill, patient, tokenNo, ipNo, createdByName } = view;
  const facts: { label: string; value: string | number }[] = [
    doctorFact(view),
    tokenNo !== null && { label: 'Token', value: tokenNo },
    // On an IPD account the notice above names it.
    ipNo !== null && !bill.onIpdAccount && { label: 'Admission', value: ipNo },
    { label: 'Billed on', value: formatDateTime(bill.createdAt) },
    { label: 'Billed by', value: createdByName },
  ].filter((fact) => !!fact);
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3">
      <div className="min-w-0">
        <dt className="text-small text-quiet">Patient</dt>
        <dd>
          <Link href={`/patients/${patient.id}`} className={linkClass}>
            {patient.name}
          </Link>
          <div className="text-small text-quiet tabular-nums">
            {[patient.uhid, ageAndSex(patient), patient.phone].filter(Boolean).join(', ')}
          </div>
        </dd>
      </div>
      {facts.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-small text-quiet">{label}</dt>
          <dd className="wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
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
              <div className="text-small font-normal text-quiet">
                {itemDetail(item)}
                <div className="tabular-nums wide:hidden">
                  {item.qty} × {formatINR(item.unitPricePaise)}
                </div>
              </div>
            </>
          ),
        },
        // On a phone these two are one line, below the name.
        {
          header: 'Quantity',
          isNumber: true,
          className: 'phone:hidden',
          cell: (item) => item.qty,
        },
        {
          header: 'Rate',
          isNumber: true,
          className: 'phone:hidden',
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
  if (payments.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3">Payments</h2>
      <DataTable
        caption="Payments and refunds on this bill"
        inset
        rows={payments}
        rowKey={(payment) => payment.id}
        empty={null}
        columns={[
          {
            header: 'Receipt',
            cell: ({ id, receiptNo, createdAt, receivedByName }) => (
              <>
                <Link
                  href={`/payments/${id}/print`}
                  className={`${linkClass} whitespace-nowrap`}
                >
                  {receiptNo}
                </Link>
                <div className="text-small font-normal text-quiet">
                  {formatDateTime(createdAt)}
                  <div>{receivedByName}</div>
                </div>
              </>
            ),
          },
          {
            header: 'Mode',
            cell: (payment) => (
              <PaymentModeCell payment={payment} mayCorrect={mayCorrect} />
            ),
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
