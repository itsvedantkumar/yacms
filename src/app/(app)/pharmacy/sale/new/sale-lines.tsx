'use client';

import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { TextButton } from '@/components/button';
import { FieldError } from '@/components/field';
import { inputClass } from '@/components/input-class';
import { SearchBox } from '@/components/search-box';
import { isTypingElsewhere } from '@/components/use-early-input';
import { StatusBadge } from '@/components/status-badge';
import { formatINR } from '@/domain/money';
import {
  countUnits,
  formatExpiry,
  inPacks,
  nextPackSize,
  splitAcrossBatches,
  unitWord,
} from '@/domain/stock';
import type { SaleMedicine } from '@/services/stock';
import { typedQuantity } from '../../quantity';

export type SaleLine = { medicine: SaleMedicine; /** As typed. */ qty: string };

type Props = {
  lines: SaleLine[];
  onChange: (lines: SaleLine[]) => void;
  errors: Record<string, string>;
  /** Moves the focus to the search box when it changes, unless it is empty. */
  focusKey?: number;
};

/**
 * Search, quantity, Enter, search again: the hands stay on the keyboard. Each medicine
 * is one line that says which batch to take from the shelf.
 */
export function SaleLines({ lines, onChange, errors: sentErrors, focusKey }: Props) {
  const searchRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // An object, so that picking the same medicine again also moves the focus.
  const [picked, setPicked] = useState<{ id: number; count: number }>();
  const [soldOut, setSoldOut] = useState<string>();
  // The server's errors go by line number, so they end with the first change.
  const [oldErrors, setOldErrors] = useState<Props['errors']>();
  const errors = sentErrors === oldErrors ? {} : sentErrors;

  function change(next: SaleLine[]) {
    setOldErrors(sentErrors);
    onChange(next);
  }

  // Said next to the quantity already.
  const isShort = lines.some(
    ({ medicine, qty }) => typedQuantity(qty) > stockOf(medicine)
  );

  const focusSearch = () => searchRef.current?.querySelector('input')?.focus();
  useEffect(() => {
    if (focusKey === undefined || isTypingElsewhere(searchRef.current)) return;
    focusSearch();
  }, [focusKey]);
  useEffect(() => {
    if (!picked) return;
    const box = listRef.current?.querySelector<HTMLInputElement>(
      `[data-medicine="${picked.id}"]`
    );
    box?.focus();
    box?.select();
  }, [picked]);

  function add(medicine: SaleMedicine) {
    if (medicine.batches.length === 0) {
      setSoldOut(`${medicine.name} is out of stock.`);
      return;
    }
    if (!lines.some((line) => line.medicine.id === medicine.id)) {
      change([...lines, { medicine, qty: '' }]);
    }
    setPicked((last) => ({ id: medicine.id, count: (last?.count ?? 0) + 1 }));
  }

  return (
    <div className="space-y-5">
      <div ref={searchRef}>
        <SearchBox<SaleMedicine>
          // Empty again after each medicine.
          key={picked?.count ?? 0}
          label={lines.length > 0 ? 'Next medicine' : 'Medicine'}
          placeholder="Type the name"
          url="/api/medicines/search"
          itemKey={(medicine) => medicine.id}
          renderItem={(medicine) => <MedicineOption medicine={medicine} />}
          onPick={add}
          onType={() => setSoldOut(undefined)}
          emptyText="Not found. Check the spelling."
          error={soldOut ?? (isShort ? undefined : errors.lines)}
        />
      </div>
      {lines.length > 0 && (
        <ul
          ref={listRef}
          aria-label="Medicines on this bill"
          className="@container divide-y divide-line border-y border-line"
        >
          {lines.map((line, i) => (
            <Line
              key={line.medicine.id}
              line={line}
              error={errors[`lines.${i}.qty`]}
              onQty={(qty) =>
                change(lines.map((old, j) => (j === i ? { ...old, qty } : old)))
              }
              onEnter={focusSearch}
              onRemove={() => {
                change(lines.filter((_, j) => j !== i));
                focusSearch();
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

const stockOf = ({ batches }: SaleMedicine) =>
  batches.reduce((total, batch) => total + batch.qtyOnHand, 0);

function MedicineOption({ medicine }: { medicine: SaleMedicine }) {
  const { name, manufacturer, unit, batches } = medicine;
  const [next] = batches;
  return (
    <div className="min-w-0">
      <div className="wrap-break-word">{name}</div>
      <div className="text-small text-quiet tabular-nums">
        {next
          ? `${formatINR(next.packMrpPaise)} for ${countUnits(next.packSize, unit)}, ${countUnits(stockOf(medicine), unit)} in stock`
          : 'Out of stock'}
        {manufacturer && `, ${manufacturer}`}
      </div>
    </div>
  );
}

type LineProps = {
  line: SaleLine;
  error?: string;
  onQty: (qty: string) => void;
  onEnter: () => void;
  onRemove: () => void;
};

function Line({ line: { medicine, qty }, error, onQty, onEnter, onRemove }: LineProps) {
  const { id, name, unit } = medicine;
  const inStock = stockOf(medicine);
  const wanted = typedQuantity(qty);
  const parts = splitAcrossBatches(medicine.batches, wanted);
  const shortage =
    wanted > inStock ? `Only ${countUnits(inStock, unit)} in stock.` : undefined;
  const problem = shortage ?? error;
  const packs = inPacks(parts, unit);
  const packSize = nextPackSize(medicine.batches, wanted);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    // On to the next medicine, not off with the bill.
    event.preventDefault();
    onEnter();
  }
  return (
    <li className="grid grid-cols-wide-auto items-start gap-x-4 gap-y-2 py-4 @2xl:grid-cols-sale-line">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="min-w-0 font-semibold wrap-break-word">{name}</span>
          {medicine.scheduleH1 && <StatusBadge tone="warn">H1</StatusBadge>}
        </div>
        <div className="text-small text-quiet tabular-nums">
          {parts.length === 0 && `${countUnits(inStock, unit)} in stock`}
          {parts.map(({ batch, qty: taken }) => (
            <div key={batch.batchNo}>
              {parts.length > 1 && `${taken} from `}
              {parts.length > 1 ? 'batch' : 'Batch'} {batch.batchNo}, exp{' '}
              {formatExpiry(batch.expiry)}
            </div>
          ))}
        </div>
      </div>
      <div className="@max-2xl:row-start-2">
        <div className="flex items-center gap-2">
          <input
            data-medicine={id}
            type="text"
            inputMode="numeric"
            enterKeyHint="next"
            autoComplete="off"
            maxLength={4}
            aria-label={`Quantity of ${name}`}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `qty-error-${id}` : undefined}
            className={`${inputClass} max-w-24 text-right tabular-nums`}
            value={qty}
            onChange={(event) => onQty(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <span>{unitWord(wanted, unit)}</span>
        </div>
        {packSize > 1 && (
          <div className="flex flex-wrap items-center gap-x-3">
            <TextButton
              aria-label={`+1 pack of ${name}`}
              onClick={() => onQty(String(wanted + packSize))}
            >
              +1 pack
            </TextButton>
            <span className="text-small text-quiet">{packs && `= ${packs}`}</span>
          </div>
        )}
        <FieldError id={`qty-error-${id}`}>{problem}</FieldError>
      </div>
      <div className="flex h-control items-center justify-end tabular-nums @max-2xl:row-start-2">
        {formatINR(parts.reduce((total, part) => total + part.grossPaise, 0))}
      </div>
      <TextButton
        className="justify-self-end @max-2xl:col-start-2 @max-2xl:row-start-1 @max-2xl:-mt-2.5"
        aria-label={`Remove ${name}`}
        onClick={onRemove}
      >
        Remove
      </TextButton>
    </li>
  );
}
