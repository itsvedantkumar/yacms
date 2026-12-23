'use client';

import { type ReactNode, useId, useState } from 'react';
import { ValidationError } from '@/domain/errors';
import { rupeesToPaise } from '@/domain/money';
import { inputClass } from './input-class';

type Props = {
  /** Without the rupee sign, which is added. */
  label: string;
  /** Shown until an amount is typed. */
  hint: string;
  expectedPaise: number;
  /** What the amount typed minus `expectedPaise` means. */
  say: (differencePaise: number) => ReactNode;
};

/** A sum on the side: compares cash in the hand with an amount. Never sent or saved. */
export function CashCheck({ label, hint, expectedPaise, say }: Props) {
  const id = useId();
  const [text, setText] = useState('');
  const typed = readPaise(text);
  return (
    <div className="flex items-center justify-between gap-4 text-small">
      <div className="min-w-0">
        <label htmlFor={id}>{label} (₹)</label>
        <output htmlFor={id} className="block text-quiet tabular-nums">
          {typed === null ? hint : say(typed - expectedPaise)}
        </output>
      </div>
      {/* The width is on the box around it, because `inputClass` fills what it is in. */}
      <div className="w-28 shrink-0">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          maxLength={15}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={`${inputClass} text-right tabular-nums`}
        />
      </div>
    </div>
  );
}

/** `null` while the box is empty or not yet an amount. */
function readPaise(text: string): number | null {
  try {
    return rupeesToPaise(text);
  } catch (error) {
    if (error instanceof ValidationError) return null;
    throw error;
  }
}
