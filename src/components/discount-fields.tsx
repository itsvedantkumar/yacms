'use client';

import { useState } from 'react';
import { TextButton } from './button';
import { TextField } from './field';
import { MoneyInput } from './money-input';

export type DiscountDraft = { amount: string; reason: string };
export const NO_DISCOUNT: DiscountDraft = { amount: '', reason: '' };

type Props = {
  value: DiscountDraft;
  onChange: (value: DiscountDraft) => void;
  /** From `previewBill`, or the server's `errors.discount`. */
  error?: string;
  /** The server's `errors.discountReason`. */
  reasonError?: string;
};

/** "Add discount", which opens the amount and its reason. */
export function DiscountFields({ value, onChange, error, reasonError }: Props) {
  const [isOpen, setIsOpen] = useState(value.amount !== '');
  if (!isOpen) {
    return <TextButton onClick={() => setIsOpen(true)}>Add discount</TextButton>;
  }
  return (
    <div className="space-y-4">
      <MoneyInput
        label="Discount"
        autoFocus={value.amount === ''}
        value={value.amount}
        onChange={(amount) => onChange({ ...value, amount })}
        error={error}
      />
      <TextField
        label="Reason for discount"
        maxLength={300}
        value={value.reason}
        onChange={(event) => onChange({ ...value, reason: event.target.value })}
        error={reasonError}
      />
      <TextButton
        onClick={() => {
          onChange(NO_DISCOUNT);
          setIsOpen(false);
        }}
      >
        Remove discount
      </TextButton>
    </div>
  );
}
