'use client';

import { TextButton } from '@/components/button';
import { TextField } from '@/components/field';
import { moneyText, typedPaise } from '@/components/money-text';
import { formatINR } from '@/domain/money';
import { countUnits, formatExpiry, parseExpiry } from '@/domain/stock';
import type { DeliveryMedicine } from '@/services/stock';
import { typedQuantity } from '../quantity';

/** Everything but the medicine is as typed. */
export type DeliveryRow = {
  key: string;
  medicine: DeliveryMedicine;
  batchNo: string;
  expiry: string;
  packs: string;
  packSize: string;
  packMrp: string;
};

const SOLD_IN_STRIPS = ['tablet', 'capsule'];

export function newRow(medicine: DeliveryMedicine): DeliveryRow {
  const { lastBatch, unit } = medicine;
  const usualSize = SOLD_IN_STRIPS.includes(unit) ? 10 : 1;
  return {
    key: crypto.randomUUID(),
    medicine,
    batchNo: '',
    expiry: '',
    packs: '',
    packSize: String(lastBatch?.packSize ?? usualSize),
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

const LABELS = {
  batchNo: 'Batch number',
  expiry: 'Expiry',
  packs: 'Packs received',
  packSize: 'Pack size',
  packMrp: 'Pack MRP (₹)',
};

type RowProps = {
  row: DeliveryRow;
  autoFocus: boolean;
  errorOf: (name: keyof DeliveryRow) => string | undefined;
  onChange: (part: Partial<DeliveryRow>) => void;
  onRemove: () => void;
};

function Row({ row, autoFocus, errorOf, onChange, onRemove }: RowProps) {
  const { name, manufacturer, unit } = row.medicine;
  const packSize = typedQuantity(row.packSize);
  const units = typedQuantity(row.packs) * packSize;
  const mrpPaise = typedPaise(row.packMrp);
  const cell = (field: keyof typeof LABELS) => ({
    label: LABELS[field],
    value: row[field],
    error: errorOf(field),
    enterKeyHint: 'next' as const,
    className: 'tabular-nums',
    onChange: (event: { target: { value: string } }) =>
      onChange({ [field]: event.target.value }),
  });
  return (
    <div
      role="group"
      aria-label={name}
      className="grid grid-cols-2 items-start gap-3 py-4 not-first:border-t not-first:border-line first:pt-0 @2xl:grid-cols-5"
    >
      <div className="col-span-full row-start-1 pr-20">
        <div className="font-semibold wrap-break-word">{name}</div>
        <div className="text-small text-quiet tabular-nums">
          {units > 0
            ? `= ${countUnits(units, unit)}${
                mrpPaise > 0 ? `, ${formatINR(Math.round(mrpPaise / packSize))} each` : ''
              }`
            : manufacturer}
        </div>
      </div>
      <TextField
        {...cell('batchNo')}
        autoFocus={autoFocus}
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={100}
      />
      <TextField
        {...cell('expiry')}
        inputMode="numeric"
        placeholder="MM/YYYY"
        maxLength={7}
        onChange={(event) => onChange({ expiry: withSlash(event.target.value) })}
        onBlur={() => onChange({ expiry: withFullYear(row.expiry) })}
      />
      <TextField {...cell('packs')} inputMode="numeric" maxLength={4} />
      <TextField {...cell('packSize')} inputMode="numeric" maxLength={4} />
      <TextField {...cell('packMrp')} inputMode="decimal" maxLength={15} />
      <TextButton
        className="col-span-full row-start-1 -my-2.5 justify-self-end"
        aria-label={`Remove ${name}`}
        onClick={onRemove}
      >
        Remove
      </TextButton>
    </div>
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
