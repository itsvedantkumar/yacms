'use client';

import { useState } from 'react';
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
import {
  ONE_PAYMENT,
  type PaymentDraft,
  PaymentFields,
  paymentsInput,
} from '../payment-fields';
import { SubmitButton } from '../submit-button';
import { useForm, useRequestId } from '../use-form';
import { refundMoney, takePayment } from './actions';

/** For a patient in a bed: money before there is a bill. */
export function TakeDepositButton({
  admissionId,
  className,
}: {
  admissionId: number;
  className?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Button className={className} onClick={() => setIsOpen(true)}>
        Take deposit
      </Button>
      {isOpen && (
        <Dialog title="Take deposit" onClose={close}>
          <DepositForm admissionId={admissionId} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

function DepositForm({
  admissionId,
  onClose,
}: {
  admissionId: number;
  onClose: () => void;
}) {
  const requestId = useRequestId();
  // Nothing is due yet, so nothing is suggested.
  const [payments, setPayments] = useState<PaymentDraft[]>(
    ONE_PAYMENT.map((row) => ({ ...row, amount: '' }))
  );
  const form = useForm(takePayment, {
    getInput: () => ({
      requestId,
      target: { admissionId },
      payments: paymentsInput(payments, 0),
    }),
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <PaymentFields
        single
        duePaise={0}
        value={payments}
        onChange={setPayments}
        errors={form.errors}
      />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Take deposit</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}

type Props = {
  /** `{ billId }`, or `{ admissionId }` for a deposit. */
  target: MoneyTarget;
  /** The button and the title of the dialog. */
  label?: string;
  className?: string;
};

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
        look="tiles"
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
