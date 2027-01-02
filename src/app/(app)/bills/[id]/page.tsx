import type { Metadata } from 'next';
import Link from 'next/link';
import { can } from '@/auth/permissions';
import { idParam, orNotFound } from '@/auth/page-access';
import { requireUser } from '@/auth/session';
import { doctorFact, itemDetail } from '@/components/bill-document';
import { linkClass } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table';
import { BILL_TYPE_LABELS, formatDateTime, MODE_CHOICES } from '@/components/format';
import { Notice } from '@/components/notice';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { RefundButton } from '@/components/payments/money-dialogs';
import { PaymentModeCell } from '@/components/payments/payment-mode-cell';
import { Split } from '@/components/split';
import { WholeNumbers } from '@/components/whole-numbers';
import { getDb } from '@/db/client';
import { formatINR } from '@/domain/money';
import { type BillView, getBill, hasShareLinks } from '@/services/bills';
import { getClinicName } from '@/services/clinic-name';
import { payoutSplits } from '@/services/payouts';
import { PayoutNote, PayoutRows } from '../../ipd/payout-rows';
import { BillPane } from '../bill-pane';
import { cancelThisBill } from './actions';

export const metadata: Metadata = { title: 'Bill' };

type Props = {
  params: Promise<{ id: string }>;
  /** `?pay=1` opens the window to collect, for a link that means "pay this". */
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
  const db = await getDb();
  const view = await orNotFound(getBill(db, actor, billId));
  const { bill } = view;
  const { pay } = await searchParams;
  const mayReverse = can(actor, 'money.reverse');
  // Of the stay: once its final bill is cancelled, it is no longer about this bill.
  const { admissionId } = bill;
  const split =
    bill.type === 'ipd' &&
    bill.status === 'issued' &&
    admissionId !== null &&
    can(actor, 'payout.enter') &&
    (await payoutSplits(db, actor, [admissionId])).get(admissionId);
  return (
    <Page
      title={`Bill ${bill.billNo}`}
      subtitle={BILL_TYPE_LABELS[bill.type]}
      back={backLink(bill)}
      menu={bill.type}
    >
      <Split
        mode="stack"
        // Whose bill it is and what comes next, also on a phone.
        paneFirst
        pane={
          <BillPane
            actor={actor}
            view={view}
            notice={<BillNotice view={view} mayReverse={mayReverse} />}
            isOwnPage
            wasShared={await hasShareLinks(db, actor, billId)}
            startsPaying={pay === '1'}
            mayRefund={mayReverse}
          >
            {mayReverse && isReversible(bill) && <OwnerButtons bill={bill} />}
          </BillPane>
        }
      >
        <About view={view} />
        <Items items={view.items} />
        <Payments payments={view.payments} mayCorrect={mayReverse} />
        {split && (
          <div className="print:hidden">
            <Panel title="Payout split" className="space-y-1">
              <PayoutRows split={split} clinicName={await getClinicName(db)} />
              <PayoutNote split={split} canChange={can(actor, 'payout.change')} />
            </Panel>
          </div>
        )}
      </Split>
    </Page>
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
    return (
      <Notice>
        On IPD account <WholeNumbers>{ipNo!}</WholeNumbers>. It is paid at discharge.
      </Notice>
    );
  }
  if (bill.balancePaise < 0 && !mayReverse) {
    return <Notice>Only the owner can give the money back.</Notice>;
  }
  return null;
}

const isReversible = ({ status, settledInBillId }: BillView['bill']) =>
  status !== 'cancelled' && settledInBillId === null;

/** Nothing is ever deleted: money goes back as a refund, a bill is marked cancelled. */
function OwnerButtons({ bill }: Pick<BillView, 'bill'>) {
  const isFinal = bill.type === 'ipd';
  const willRefund = !isFinal && bill.paidPaise > 0;
  return (
    <>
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
    </>
  );
}

const CANCEL_EFFECT = {
  opd: 'The bill keeps its number and is marked as cancelled.',
  lab: 'The bill keeps its number and is marked as cancelled.',
  pharmacy: 'The bill is marked as cancelled and the medicines go back into stock.',
  ipd: 'The patient is admitted again and the payments become deposits.',
};

function About({ view }: { view: BillView }) {
  const { bill, tokenNo, ipNo, createdByName } = view;
  const facts: { label: string; value: string | number }[] = [
    doctorFact(view),
    tokenNo !== null && { label: 'Token', value: tokenNo },
    // On an IPD account the notice above names it.
    ipNo !== null && !bill.onIpdAccount && { label: 'Admission', value: ipNo },
    { label: 'Billed on', value: formatDateTime(bill.createdAt) },
    { label: 'Billed by', value: createdByName },
  ].filter((fact) => !!fact);
  return (
    <Panel>
      {/* On a phone like the rows of a table, else side by side as far as they fit. */}
      <dl className="flex gap-x-8 gap-y-3 tabular-nums wide:flex-wrap phone:flex-col phone:gap-y-1">
        {facts.map(({ label, value }) => (
          <div
            key={label}
            className="min-w-0 phone:flex phone:justify-between phone:gap-4"
          >
            <dt className="shrink-0 text-small text-quiet">{label}</dt>
            <dd className="font-medium wrap-anywhere phone:text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function Items({ items }: Pick<BillView, 'items'>) {
  return (
    <DataTable
      title="Items"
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
                  <WholeNumbers>{item.description}</WholeNumbers>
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
    <DataTable
      title="Payments"
      caption="Payments and refunds on this bill"
      rows={payments}
      rowKey={(payment) => payment.id}
      rowHref={(payment) => `/payments/${payment.id}/print`}
      empty={null}
      columns={[
        {
          header: 'Receipt',
          cell: ({ receiptNo, createdAt, receivedByName }) => (
            <>
              <span className="whitespace-nowrap">{receiptNo}</span>
              <div className="text-small font-normal text-quiet">
                {formatDateTime(createdAt)}, {receivedByName}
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
  );
}
