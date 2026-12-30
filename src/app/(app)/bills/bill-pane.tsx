import Link from 'next/link';
import type { ReactNode } from 'react';
import { type Actor, can, OWNER_ONLY_MESSAGE } from '@/auth/permissions';
import { AmountLine } from '@/components/amount-line';
import { Avatar } from '@/components/avatar';
import { LinkButton, linkClass } from '@/components/button';
import { ageAndSex } from '@/components/format';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { CollectButton } from '@/components/payments/collect-dialog';
import { RefundButton } from '@/components/payments/money-dialogs';
import { BillStatusBadge } from '@/components/status-badge';
import { formatINR } from '@/domain/money';
import type { BillView, PatientSummary } from '@/services/bills/views';
import { ShareButtons } from './[id]/share-buttons';

type Bill = BillView['bill'];

/** Who a pane is about: the name leads to the patient, and below it are the ID and more. */
export function PaneHead({
  patient,
  mustCall = false,
  children,
}: {
  patient: PatientSummary;
  /** The phone number then stands below, to be pressed. */
  mustCall?: boolean;
  /** Further lines, each a `<p>`. */
  children?: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <Avatar id={patient.id} name={patient.name} size="lg" className="mt-0.5" />
      <div className="min-w-0 text-quiet tabular-nums">
        <h2 className="text-title wrap-break-word">
          <Link href={`/patients/${patient.id}`} className={linkClass}>
            {patient.name}
          </Link>
        </h2>
        <p>
          {[patient.uhid, ageAndSex(patient), !mustCall && patient.phone]
            .filter(Boolean)
            .join(', ')}
        </p>
        {children}
      </div>
    </div>
  );
}

const isOpen = (bill: Bill) => bill.status === 'issued' && !bill.onIpdAccount;

/** The number and status of a bill, and what it comes to. */
export function BillCard({
  bill,
  isOwnPage = false,
}: {
  bill: Bill;
  /** On the page of the bill its number leads nowhere. */
  isOwnPage?: boolean;
}) {
  const parts = [
    { label: 'Discount', paise: -bill.discountPaise },
    { label: 'Round off', paise: bill.roundOffPaise },
  ].filter(({ paise }) => paise !== 0);
  return (
    <Panel className="space-y-1">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
        {isOwnPage ? (
          <span className="font-medium">{bill.billNo}</span>
        ) : (
          <Link href={`/bills/${bill.id}`} className={linkClass}>
            {bill.billNo}
          </Link>
        )}
        <BillStatusBadge bill={bill} />
      </div>
      {parts.length > 0 && <AmountLine label="Subtotal" paise={bill.subtotalPaise} />}
      {parts.map((part) => (
        <AmountLine key={part.label} {...part} />
      ))}
      <AmountLine label="Total" paise={bill.totalPaise} isStrong />
      {isOpen(bill) && (
        <>
          <AmountLine label="Paid" paise={bill.paidPaise} />
          <AmountLine
            label={bill.balancePaise < 0 ? 'Refund due' : 'Balance due'}
            paise={Math.abs(bill.balancePaise)}
            isResult
          />
        </>
      )}
      {bill.taxPaise > 0 && (
        <p className="text-small text-quiet">
          GST in this total: {formatINR(bill.taxPaise)}
        </p>
      )}
      {bill.discountReason && (
        <p className="text-small text-quiet">Discount reason: {bill.discountReason}</p>
      )}
    </Panel>
  );
}

type Props = {
  /** Who looks at it: not everyone who may see a bill may take a payment on it. */
  actor: Actor;
  view: Pick<BillView, 'bill' | 'patient'>;
  /** Further lines about the visit or the day, each a `<p>`. */
  about?: ReactNode;
  /** A `Notice`, such as why nothing can be paid. */
  notice?: ReactNode;
  isOwnPage?: boolean;
  /** Someone can open it through a link, which can then be turned off here. */
  wasShared?: boolean;
  /** Opens the window to collect at once, when there is something to pay. */
  startsPaying?: boolean;
  /** Has `money.reverse`. */
  mayRefund?: boolean;
  /** The doctor is away: the next step is to call and move, so nothing here is blue. */
  mustCall?: boolean;
  /** The buttons that are rarely needed or take something away. */
  children?: ReactNode;
};

/**
 * One bill in a pane, in the same order wherever it is shown: whose it is, its number and
 * status, the money, the next step, print and share, and last what is rarely needed.
 */
export function BillPane({
  actor,
  view: { bill, patient },
  about,
  notice,
  isOwnPage,
  wasShared,
  startsPaying,
  mayRefund = false,
  mustCall = false,
  children,
}: Props) {
  const target = { billId: bill.id };
  const isDue = isOpen(bill) && bill.balancePaise > 0;
  const canPay = isDue && can(actor, `payment.take.${bill.type}`);
  const mustRefund = isOpen(bill) && bill.balancePaise < 0 && mayRefund;
  const isPrintNext = !canPay && !mustRefund && !mustCall;
  return (
    // A tablet has room for the buttons beside the money.
    <div
      data-bill-pane
      className="grid grid-cols-1 items-start gap-5 @3xl/main:grid-cols-2 beside:grid-cols-1"
    >
      <div className="grid grid-cols-1 gap-5 @3xl/main:col-span-full">
        <PaneHead patient={patient} mustCall={mustCall}>
          {about}
        </PaneHead>
        {notice}
        {isDue && !canPay && <Notice>{OWNER_ONLY_MESSAGE}</Notice>}
      </div>
      <BillCard bill={bill} isOwnPage={isOwnPage} />
      <div className="grid grid-cols-1 gap-5 print:hidden">
        {/* Two in a row, those at the right as wide as each other. */}
        <div className="grid grid-cols-wide-auto gap-2">
          {canPay && (
            <CollectButton
              name={patient.name}
              what={{ billId: bill.id, duePaise: bill.balancePaise }}
              startsOpen={startsPaying}
              variant={mustCall ? 'secondary' : 'primary'}
            />
          )}
          {mustRefund && (
            <RefundButton
              target={target}
              maxPaise={bill.paidPaise}
              suggestedPaise={-bill.balancePaise}
              variant={mustCall ? 'danger' : 'primary'}
            />
          )}
          <LinkButton
            href={`/bills/${bill.id}/print`}
            variant={isPrintNext ? 'primary' : 'secondary'}
            icon={isPrintNext ? 'print' : undefined}
            className={canPay || mustRefund ? '' : 'col-span-full'}
          >
            Print
          </LinkButton>
          <ShareButtons
            billId={bill.id}
            hasPhone={patient.phone !== null}
            wasShared={wasShared}
          />
        </div>
        <div className="flex flex-wrap gap-2 *:grow empty:hidden">{children}</div>
      </div>
    </div>
  );
}
