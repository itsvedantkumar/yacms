'use client';

import { type ReactNode, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { collectVisitFee } from '@/app/(app)/opd/actions';
import { useVisitFee } from '@/app/(app)/opd/fee-fields';
import { ItemsFields } from '@/app/(app)/opd/items-fields';
import { VISIT_TYPE_LABELS } from '@/app/(app)/opd/visit-facts';
import { formatINR } from '@/domain/money';
import type { Visit } from '@/services/appointments';
import type { Service } from '@/services/catalog';
import { BillSummary } from '../bill-summary';
import { Button, TextButton } from '../button';
import { ChoiceCards } from '../choice-cards';
import { Dialog } from '../dialog';
import { DiscountFields } from '../discount-fields';
import { FormError } from '../form-error';
import { MODE_CHOICES, MODE_LABELS } from '../format';
import { typedPaise } from '../money-text';
import {
  ONE_PAYMENT,
  type PaymentDraft,
  PaymentFields,
  type PaymentInput,
  paymentsInput,
} from '../payment-fields';
import { SubmitButton } from '../submit-button';
import { useToast } from '../toast';
import { useForm, useRequestId } from '../use-form';
import { takePayment } from './actions';

/** The fee of a visit without a bill, which is then written, or what is left of a bill. */
export type ToCollect =
  | {
      visit: Pick<Visit, 'id' | 'visitType' | 'feePaise'> & { doctorId: number };
      /** What can be added to the fee. */
      services: Service[];
    }
  | { billId: number; duePaise: number };

type Props = {
  /** Who pays. */
  name: string;
  what: ToCollect;
  variant?: 'primary' | 'secondary' | 'soft';
  /** `little` in a row, where the amount stands beside it already. */
  size?: 'normal' | 'little';
  className?: string;
  /** For a link that means "pay this". */
  startsOpen?: boolean;
  /**
   * Where the focus goes when the money is in and the button is gone: to the link of its
   * row, where that stays in the list, or to the page.
   */
  focusAfter?: 'row' | 'page';
  onCollected?: () => void;
};

/**
 * The one way to take a fee or a balance: a button that opens the window for it. Render it
 * only for someone who may (`bill.create.opd`, `payment.take.<type>`).
 */
export function CollectButton({
  name,
  what,
  variant = 'primary',
  size = 'normal',
  className,
  startsOpen = false,
  focusAfter = 'page',
  onCollected,
}: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(startsOpen);
  // A window cannot be part of the HTML from the server.
  const isInBrowser = useSyncExternalStore(
    noChanges,
    () => true,
    () => false
  );
  const duePaise = 'visit' in what ? what.visit.feePaise : what.duePaise;
  const isFree = duePaise === 0;
  const withAmount = `Collect ${formatINR(duePaise)}`;

  function close() {
    flushSync(() => setIsOpen(false));
    // By itself Safari gives it back to nothing: a click does not focus a button there.
    button.current?.focus();
  }
  function onDone() {
    const row = focusAfter === 'row' ? button.current?.closest('tr, li') : null;
    const next = row?.querySelector('a') ?? document.getElementById('content');
    // First, because a window gives the focus back when it closes.
    flushSync(() => setIsOpen(false));
    next?.focus({ preventScroll: true });
    onCollected?.();
  }
  return (
    <>
      <Button
        ref={button}
        variant={variant}
        size={size}
        className={className}
        aria-label={
          isFree
            ? `Add item for ${name}`
            : size === 'little'
              ? `${withAmount} from ${name}`
              : undefined
        }
        onClick={() => setIsOpen(true)}
      >
        {isFree ? 'Add item' : size === 'little' ? 'Collect' : withAmount}
      </Button>
      {isOpen && isInBrowser && (
        <Dialog
          isNarrow
          titleLook="quiet"
          title={
            <>
              <span className="sr-only">Collect from </span>
              {name}
            </>
          }
          onClose={close}
        >
          {'visit' in what ? (
            <VisitForm name={name} {...what} onDone={onDone} />
          ) : (
            <BillForm name={name} {...what} onDone={onDone} />
          )}
        </Dialog>
      )}
    </>
  );
}

const noChanges = () => () => {};

type FormProps<Kind> = Extract<ToCollect, Kind> & { name: string; onDone: () => void };

/** Writes the bill of a visit and takes its fee: both are saved or neither. */
function VisitForm({
  name,
  visit,
  services,
  onDone,
}: FormProps<{ services: Service[] }>) {
  const say = useSayCollected(name);
  const fee = useVisitFee(
    services,
    { label: VISIT_TYPE_LABELS[visit.visitType], paise: visit.feePaise },
    visit.doctorId
  );
  const isFree = visit.feePaise === 0;
  const [hasItems, setHasItems] = useState(isFree);
  const { bill, extras, setExtras, input } = fee;
  const form = useForm(collectVisitFee, {
    getInput: () => ({ appointmentId: visit.id, ...input }),
    onDone: (data) => {
      say(input.payments, data!.billId);
      onDone();
    },
  });
  return (
    <form onSubmit={form.onSubmit}>
      <Money
        duePaise={bill.totalPaise}
        payments={fee.payments}
        onPayments={fee.setPayments}
        sent={input.payments}
        errors={form.errors}
        more="Discount, part payment"
        startsWithMore={isFree}
        // Without anything to pay for there is no bill.
        canSend={!isFree || fee.lines.length > 0}
        isPending={form.isPending}
        error={<FormError state={form.state} />}
      >
        <div>
          <DiscountFields
            value={extras.discount}
            onChange={(discount) => setExtras({ ...extras, discount })}
            error={fee.discountError ?? form.errors.discount}
            reasonError={form.errors.discountReason}
          />
        </div>
        {hasItems ? (
          <ItemsFields
            services={services}
            value={extras.items}
            onChange={(items) => setExtras({ ...extras, items })}
            errors={form.errors}
          />
        ) : (
          <div>
            <TextButton onClick={() => setHasItems(true)}>Add item</TextButton>
          </div>
        )}
        {(bill.discountPaise > 0 || fee.lines.length > 0) && (
          <div className="border-t border-line pt-4">
            <BillSummary bill={bill} label="Fee to collect" />
          </div>
        )}
      </Money>
    </form>
  );
}

/** Takes what is left of a bill, or a part of it. */
function BillForm({ name, billId, duePaise, onDone }: FormProps<{ billId: number }>) {
  const say = useSayCollected(name);
  const requestId = useRequestId();
  const [payments, setPayments] = useState(ONE_PAYMENT);
  const sent = paymentsInput(payments, duePaise);
  const form = useForm(takePayment, {
    getInput: () => ({ requestId, target: { billId }, payments: sent }),
    onDone: () => {
      say(sent, billId);
      onDone();
    },
  });
  return (
    <form onSubmit={form.onSubmit}>
      <Money
        single
        duePaise={duePaise}
        payments={payments}
        onPayments={setPayments}
        sent={sent}
        errors={form.errors}
        more="Part payment"
        canSend
        isPending={form.isPending}
        error={<FormError state={form.state} />}
      />
    </form>
  );
}

type MoneyProps = {
  duePaise: number;
  payments: PaymentDraft[];
  onPayments: (payments: PaymentDraft[]) => void;
  /** As the action gets them. */
  sent: PaymentInput[];
  errors: Record<string, string>;
  /** Start of the line that opens the rest of the window. */
  more: string;
  startsWithMore?: boolean;
  single?: boolean;
  canSend: boolean;
  isPending: boolean;
  /** The `FormError`. */
  error: ReactNode;
  /** What else the rest of the window has. */
  children?: ReactNode;
};

/**
 * The amount, how it is paid and the button: for nearly everyone that is all. The rest
 * opens in the same window, also when the server finds something wrong in there.
 */
function Money({
  duePaise,
  payments,
  onPayments,
  sent,
  errors,
  more,
  startsWithMore = false,
  single,
  canSend,
  isPending,
  error,
  children,
}: MoneyProps) {
  const [isAsked, setIsAsked] = useState(startsWithMore);
  const isOpen = isAsked || Object.keys(errors).length > 0;
  const [first] = payments;
  const sumPaise = sumOf(sent);
  return (
    <>
      <p className="mt-0.5 mb-5 text-amount font-semibold tabular-nums">
        <span aria-live="polite">{formatINR(duePaise)}</span>
      </p>
      <div className="space-y-5">
        {!isOpen && (
          <div className="grid justify-items-start gap-2">
            <div className="w-full">
              <ChoiceCards
                legend="Payment mode"
                isLegendHidden
                look="tiles"
                choices={MODE_CHOICES}
                value={first!.mode}
                onChange={(mode) => onPayments([{ ...first!, mode }])}
              />
            </div>
            <TextButton onClick={() => setIsAsked(true)}>
              {more} or {first!.mode === 'cash' ? 'change' : 'reference number'}
            </TextButton>
          </div>
        )}
        {isOpen && duePaise > 0 && (
          <PaymentFields
            single={single}
            isLegendHidden
            startsAtAmount={isAsked}
            duePaise={duePaise}
            value={payments}
            onChange={onPayments}
            errors={errors}
          />
        )}
        {isOpen && children}
        {error}
        {canSend && (
          <SubmitButton isPending={isPending}>
            {sumPaise > 0 || single
              ? `Collect ${formatINR(sumPaise)}`
              : 'Save bill, collect nothing'}
          </SubmitButton>
        )}
      </div>
    </>
  );
}

const sumOf = (payments: PaymentInput[]) =>
  payments.reduce((sum, { amount }) => sum + typedPaise(amount), 0);

/** "₹300 collected from Nafisa Merchant, Cash." */
function useSayCollected(name: string) {
  const say = useToast();
  return (payments: PaymentInput[], billId: number) => {
    const modes = [...new Set(payments.map(({ mode }) => MODE_LABELS[mode]))];
    say(
      payments.length > 0
        ? `${formatINR(sumOf(payments))} collected from ${name}, ${modes.join(' and ')}.`
        : `Bill saved for ${name}. Nothing was collected.`,
      { href: `/bills/${billId}/print`, label: 'Print bill' }
    );
  };
}
