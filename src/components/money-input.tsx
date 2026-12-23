'use client';

import { TextField } from './field';

type Props = {
  /** Without the rupee sign, which is added. */
  label: string;
  /** The text as typed. Send it as it is; the action reads it with `rupeesSchema`. */
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  autoFocus?: boolean;
};

export function MoneyInput({ label, onChange, ...field }: Props) {
  return (
    <TextField
      label={`${label} (₹)`}
      inputMode="decimal"
      maxLength={15}
      className="tabular-nums"
      onChange={(event) => onChange(event.target.value)}
      // So that typing replaces a suggested amount.
      onFocus={(event) => event.target.select()}
      {...field}
    />
  );
}
