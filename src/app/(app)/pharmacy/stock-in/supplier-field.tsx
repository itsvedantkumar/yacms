'use client';

import { useId } from 'react';
import { TextField } from '@/components/field';

type Props = {
  /** Offered while typing, so that a supplier keeps one spelling. */
  suppliers: string[];
  value: string;
  onChange: (text: string) => void;
  error?: string;
  autoFocus?: boolean;
};

export function SupplierField({ suppliers, value, onChange, error, autoFocus }: Props) {
  const listId = useId();
  return (
    <div>
      <TextField
        label="Supplier"
        optional
        autoCapitalize="words"
        enterKeyHint="next"
        maxLength={100}
        list={listId}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        error={error}
      />
      <datalist id={listId}>
        {suppliers.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </div>
  );
}
