'use client';

import { type RefObject, useRef, useState } from 'react';
import { TextField } from '@/components/field';
import { useEarlyInput } from '@/components/use-early-input';
import { formatINR } from '@/domain/money';

export type LabTest = { id: number; name: string; pricePaise: number };

type Props = {
  tests: LabTest[];
  chosenIds: number[];
  onToggle: (id: number) => void;
  error?: string;
  boxRef: RefObject<HTMLInputElement | null>;
  autoFocus: boolean;
};

/** The price list to tick from. Typing narrows it, and Enter ticks the only one left. */
export function TestPicker({
  tests,
  chosenIds,
  onToggle,
  error,
  boxRef,
  autoFocus,
}: Props) {
  const [typed, setTyped] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  useEarlyInput(listRef);
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = tests.filter(({ name }) =>
    words.every((word) => name.toLowerCase().includes(word))
  );
  const only = words.length > 0 && shown.length === 1 ? shown[0]! : null;

  function tickOnly() {
    if (!only) return;
    if (!chosenIds.includes(only.id)) onToggle(only.id);
    setTyped('');
  }

  return (
    <div>
      <TextField
        ref={boxRef}
        label="Tests"
        placeholder={`Type to find one of ${tests.length} tests`}
        maxLength={60}
        spellCheck={false}
        autoFocus={autoFocus}
        enterKeyHint="done"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        // The next search replaces the last one.
        onFocus={(event) => event.target.select()}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          // Never saves the bill from here.
          event.preventDefault();
          tickOnly();
        }}
        error={error}
      />
      <p role="status" className="mt-1 text-small text-quiet empty:hidden">
        {only && !chosenIds.includes(only.id) && 'Press Enter to add it.'}
        {shown.length === 0 && 'No test found. The owner can add it in Settings.'}
      </p>
      <ul
        ref={listRef}
        aria-label="Lab tests"
        className="-mx-1 mt-2 grid max-h-[55dvh] gap-2 overflow-y-auto p-1 lg:grid-cols-2"
      >
        {shown.map(({ id, name, pricePaise }) => (
          <li key={id}>
            <label className="flex h-full min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-edge bg-white px-3.5 py-2.5 has-checked:border-accent has-checked:bg-tint has-checked:inset-ring has-checked:inset-ring-accent">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-accent"
                checked={chosenIds.includes(id)}
                onChange={() => onToggle(id)}
              />
              <span className="min-w-0 wrap-break-word">{name}</span>
              <span className="ml-auto text-small whitespace-nowrap text-quiet tabular-nums">
                {formatINR(pricePaise)}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
