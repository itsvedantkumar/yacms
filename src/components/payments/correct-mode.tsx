'use client';

import { useState } from 'react';
import { formatINR } from '@/domain/money';
import type { PaymentMode } from '@/services/bills/money';
import { Button, TextButton } from '../button';
import { ChoiceCards } from '../choice-cards';
import { Dialog, DialogButtons } from '../dialog';
import { TextAreaField } from '../field';
import { FormError } from '../form-error';
import { MODE_CHOICES, MODE_LABELS } from '../format';
import { SubmitButton } from '../submit-button';
import { useForm } from '../use-form';
import { correctMode } from './actions';

type Props = {
  payment: { id: number; receiptNo: string; mode: PaymentMode; amountPaise: number };
};

/** For the owner, on the day of the payment. `PaymentModeCell` knows when to show it. */
export function CorrectModeButton({ payment }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      {/* As tall as a finger needs, without making the row of the table taller. */}
      <TextButton
        className="-my-3 print:hidden"
        aria-label={`Correct the mode of ${payment.receiptNo}`}
        onClick={() => setIsOpen(true)}
      >
        Correct
      </TextButton>
      {isOpen && (
        <Dialog title="Correct the payment mode" onClose={close}>
          <CorrectModeForm payment={payment} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

function CorrectModeForm({ payment, onClose }: Props & { onClose: () => void }) {
  const [mode, setMode] = useState<PaymentMode | null>(null);
  const [reason, setReason] = useState('');
  const form = useForm(correctMode, {
    // Without a choice the server answers with the message for it.
    getInput: () => ({ paymentId: payment.id, mode: mode!, reason }),
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <p>
        {formatINR(payment.amountPaise)} is saved as {MODE_LABELS[payment.mode]}, receipt{' '}
        {payment.receiptNo}. The amount stays the same.
      </p>
      <ChoiceCards
        legend="It was paid by"
        choices={MODE_CHOICES.filter(({ value }) => value !== payment.mode)}
        columns={3}
        value={mode}
        onChange={setMode}
        // `amount` is the cash limit.
        error={form.errors.mode ?? form.errors.amount}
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
        <SubmitButton isPending={form.isPending}>Save</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
