'use client';

import type { ComponentProps } from 'react';
import { TextField } from '@/components/field';
import { formatExpiry, parseExpiry } from '@/domain/stock';

type Props = Omit<
  ComponentProps<typeof TextField>,
  'value' | 'onChange' | 'onBlur' | 'inputMode' | 'placeholder' | 'maxLength'
> & { value: string; onChange: (text: string) => void };

/** The month and year printed on a pack. Holds the text as typed. */
export function MonthField({ value, onChange, ...field }: Props) {
  return (
    <TextField
      {...field}
      className="tabular-nums"
      inputMode="numeric"
      placeholder="MM/YYYY"
      maxLength={7}
      value={value}
      onChange={(event) => onChange(withSlash(event.target.value))}
      onBlur={() => onChange(withFullYear(value))}
    />
  );
}

/** A number pad has no slash, so `0227` becomes `02/27` while it is typed. */
function withSlash(text: string): string {
  return /^\d{3,}$/.test(text) ? `${text.slice(0, 2)}/${text.slice(2)}` : text;
}

/** `02/27` becomes `02/2027`; anything unclear stays for the server to explain. */
function withFullYear(text: string): string {
  try {
    return formatExpiry(parseExpiry(text));
  } catch {
    return text;
  }
}
