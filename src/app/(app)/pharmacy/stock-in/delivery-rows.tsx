'use client';

import { TextButton } from '@/components/button';
import { moneyText } from '@/components/money-text';
import type { DeliveryMedicine } from '@/services/stock';
import { BatchFields } from './batch-fields';
import { batchSum, type TypedBatch, usualPackSize } from './typed-batch';

export type DeliveryRow = TypedBatch & { key: string; medicine: DeliveryMedicine };

export function newRow(medicine: DeliveryMedicine): DeliveryRow {
  const { lastBatch, unit } = medicine;
  return {
    key: crypto.randomUUID(),
    medicine,
    batchNo: '',
    mfgDate: '',
    expiry: '',
    packs: '',
    packSize: lastBatch ? String(lastBatch.packSize) : usualPackSize(unit),
    packMrp: lastBatch ? moneyText(lastBatch.packMrpPaise) : '',
  };
}

type Props = {
  rows: DeliveryRow[];
  onChange: (rows: DeliveryRow[]) => void;
  errorOf: (row: DeliveryRow, name: keyof DeliveryRow) => string | undefined;
  /** Any other row takes the focus when it appears. */
  skipFocusKey?: string;
};

/** Each medicine is a block with labelled boxes, in one row where they fit. */
export function DeliveryRows({ rows, onChange, errorOf, skipFocusKey }: Props) {
  if (rows.length === 0) return null;
  return (
    <div className="@container border-b border-line">
      {rows.map((row) => (
        <Row
          key={row.key}
          row={row}
          autoFocus={row.key !== skipFocusKey}
          errorOf={(name) => errorOf(row, name)}
          onChange={(part) =>
            onChange(rows.map((old) => (old === row ? { ...old, ...part } : old)))
          }
          onRemove={() => onChange(rows.filter((old) => old !== row))}
        />
      ))}
    </div>
  );
}

type RowProps = {
  row: DeliveryRow;
  autoFocus: boolean;
  errorOf: (name: keyof TypedBatch) => string | undefined;
  onChange: (part: Partial<TypedBatch>) => void;
  onRemove: () => void;
};

function Row({ row, autoFocus, errorOf, onChange, onRemove }: RowProps) {
  const { name, manufacturer, unit } = row.medicine;
  return (
    <div
      role="group"
      aria-label={name}
      className="grid grid-cols-wide-auto items-start gap-3 py-4 not-first:border-t not-first:border-line first:pt-0"
    >
      <div className="min-w-0">
        <div className="font-semibold wrap-break-word">{name}</div>
        <div className="text-small text-quiet tabular-nums">
          {batchSum(row, unit) || manufacturer}
        </div>
      </div>
      <div className="col-span-full min-w-0">
        <BatchFields
          batch={row}
          onChange={onChange}
          errorOf={errorOf}
          autoFocus={autoFocus}
        />
      </div>
      {/* Last for the keyboard, beside the name for the eye. */}
      <TextButton
        className="col-start-2 row-start-1 -my-2.5"
        aria-label={`Remove ${name}`}
        onClick={onRemove}
      >
        Remove
      </TextButton>
    </div>
  );
}
