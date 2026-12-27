'use client';

import { TextField } from '@/components/field';
import { MonthField } from './month-field';
import type { TypedBatch } from './typed-batch';

type Props = {
  batch: TypedBatch;
  onChange: (part: Partial<TypedBatch>) => void;
  errorOf: (name: keyof TypedBatch) => string | undefined;
  autoFocus?: boolean;
};

/**
 * The boxes in the order of the pack. In a dialog and on a phone the batch number has a row
 * of its own, because it must be read back in full; where they fit, all six stand in one,
 * with the room that is left for it. The element around them is the `@container`.
 */
export function BatchFields({ batch, onChange, errorOf, autoFocus }: Props) {
  const box = (name: keyof TypedBatch) => ({
    value: batch[name],
    error: errorOf(name),
    enterKeyHint: 'next' as const,
  });
  const typed = (name: keyof TypedBatch) => ({
    ...box(name),
    className: 'tabular-nums',
    onChange: (event: { target: { value: string } }) =>
      onChange({ [name]: event.target.value }),
  });
  const month = (name: 'mfgDate' | 'expiry') => ({
    ...box(name),
    onChange: (text: string) => onChange({ [name]: text }),
  });
  return (
    <div className="grid grid-cols-6 items-start gap-3 @2xl:flex @2xl:gap-2">
      <div className="col-span-full min-w-0 flex-1">
        <TextField
          {...typed('batchNo')}
          label="Batch number"
          autoFocus={autoFocus}
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={100}
        />
      </div>
      <div className="col-span-3 min-w-0 @2xl:w-27">
        <MonthField {...month('mfgDate')} label="Mfg. date" />
      </div>
      <div className="col-span-3 min-w-0 @2xl:w-27">
        <MonthField {...month('expiry')} label="Expiry" />
      </div>
      <div className="col-span-3 min-w-0 @xs:col-span-2 @2xl:w-26">
        <TextField
          {...typed('packs')}
          label="Packs received"
          inputMode="numeric"
          maxLength={4}
        />
      </div>
      <div className="col-span-3 min-w-0 @xs:col-span-2 @2xl:w-20">
        <TextField
          {...typed('packSize')}
          label="Pack size"
          inputMode="numeric"
          maxLength={4}
        />
      </div>
      <div className="col-span-full min-w-0 @xs:col-span-2 @2xl:w-25">
        <TextField
          {...typed('packMrp')}
          label="Pack MRP (₹)"
          inputMode="decimal"
          maxLength={15}
        />
      </div>
    </div>
  );
}
