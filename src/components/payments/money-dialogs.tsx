'use client';

import { useState, useSyncExternalStore } from 'react';
import { formatINR } from '@/domain/money';
import type { MoneyTarget } from '@/services/bills';
import type { PaymentMode } from '@/services/bills/money';
import { Button } from '../button';
import { ChoiceCards } from '../choice-cards';
import { Dialog, DialogButtons } from '../dialog';
import { TextAreaField } from '../field';
import { FormError } from '../form-error';
import { MODE_CHOICES } from '../format';
import { MoneyInput } from '../money-input';
import { moneyText } from '../money-text';
import { ONE_PAYMENT, PaymentFields, paymentsInput } from '../payment-fields';
import { SubmitButton } from '../submit-button';
import { useForm, useRequestId } from '../use-form';
import { refundMoney, takePayment } from './actions';

type Props = {
  /** `{ billId }`, or `{ admissionId }` for a deposit. */
  target: MoneyTarget;
  /** The button and the title of the dialog. */
  label?: string;
  className?: string;
};

/** A button that opens "Take payment". Reloads the page's data when it is saved. */
export function TakePaymentButton({
  label = 'Take payment',
  duePaise,
  variant = 'primary',
  startsOpen = false,
  className,
  target,
}: Props & {
  /** The balance to suggest. Leave out for a deposit: the box then starts empty. */
  duePaise?: number;
  variant?: 'primary' | 'secondary';
  /** For a link that means "pay this". */
  startsOpen?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(startsOpen);
  // A dialog cannot be part of the HTML from the server.
  const isInBrowser = useSyncExternalStore(
    noChanges,
    () => true,
    () => false
  );
  const close = () => setIsOpen(false);
  return (
    <>
      <Button variant={variant} className={className} onClick={() => setIsOpen(true)}>
        {label}
      </Button>
      {isOpen && isInBrowser && (
        <Dialog title={label} onClose={close}>
          <PaymentForm target={target} duePaise={duePaise} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

const noChanges = () => () => {};

type FormProps = Pick<Props, 'target'> & { duePaise?: number; onClose: () => void };

function PaymentForm({ target, duePaise = 0, onClose }: FormProps) {
  const requestId = useRequestId();
  const [payments, setPayments] = useState(
    duePaise > 0 ? ONE_PAYMENT : ONE_PAYMENT.map((row) => ({ ...row, amount: '' }))
  );
  const form = useForm(takePayment, {
    getInput: () => ({ requestId, target, payments: paymentsInput(payments, duePaise) }),
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      {duePaise > 0 && (
        <p className="flex justify-between gap-4 text-title font-semibold tabular-nums">
          <span>Balance due</span> <span>{formatINR(duePaise)}</span>
        </p>
      )}
      <PaymentFields
        single
        duePaise={duePaise}
        value={payments}
        onChange={setPayments}
        errors={form.errors}
      />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Save payment</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}

/** For the owner: a button that opens "Refund money". */
export function RefundButton({
  label = 'Refund money',
  maxPaise,
  suggestedPaise = maxPaise,
  variant = 'danger',
  className,
  target,
}: Props & {
  /** `primary` where the refund is the next step. */
  variant?: 'primary' | 'danger';
  /** What was paid on the bill, or what is left of the deposits. */
  maxPaise: number;
  /** What the box starts with, when it is not all of it. */
  suggestedPaise?: number;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  const props = { target, maxPaise, suggestedPaise };
  return (
    <>
      <Button variant={variant} className={className} onClick={() => setIsOpen(true)}>
        {label}
      </Button>
      {isOpen && (
        <Dialog title={label} onClose={close}>
          <RefundForm {...props} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

function RefundForm({
  target,
  maxPaise,
  suggestedPaise,
  onClose,
}: Pick<Props, 'target'> & {
  maxPaise: number;
  suggestedPaise: number;
  onClose: () => void;
}) {
  const requestId = useRequestId();
  const [mode, setMode] = useState<PaymentMode>('cash');
  const [amount, setAmount] = useState(moneyText(suggestedPaise));
  const [reason, setReason] = useState('');
  const form = useForm(refundMoney, {
    getInput: () => ({ requestId, target, mode, amount, reason }),
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <ChoiceCards
        legend="Money is given back by"
        choices={MODE_CHOICES}
        columns={2}
        value={mode}
        onChange={setMode}
      />
      <MoneyInput
        label="Amount given back"
        value={amount}
        onChange={setAmount}
        error={form.errors.amount}
        hint={`At most ${formatINR(maxPaise)}, which is what was paid.`}
      />
      <TextAreaField
        label="Reason"
        maxLength={300}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={form.errors.reason}
      />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton variant="danger" isPending={form.isPending}>
          Refund money
        </SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
