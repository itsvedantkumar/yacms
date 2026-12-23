'use client';

import { useId } from 'react';
import { TextButton } from '@/components/button';
import { FieldError, TextField } from '@/components/field';
import { inputClass } from '@/components/input-class';
import { MoneyInput } from '@/components/money-input';
import { formatINR } from '@/domain/money';
import type { Service } from '@/services/catalog';
import type { ItemsDraft } from './items';

type Props = {
  services: Service[];
  value: ItemsDraft;
  onChange: (value: ItemsDraft) => void;
  /** Keyed `lines.0.qty`, in the order of `itemLines`. */
  errors: Record<string, string>;
};

/** Tick services from the price list, and add what is not on it. */
export function ItemsFields({ services, value, onChange, errors }: Props) {
  const errorId = useId();
  const { quantities, others } = value;
  const ticked = services.filter(({ id }) => quantities[id] !== undefined);

  function setQuantity(id: number, qty: string | undefined) {
    const next = { ...quantities };
    if (qty === undefined) delete next[id];
    else next[id] = qty;
    onChange({ ...value, quantities: next });
  }
  function changeOther(index: number, part: Partial<ItemsDraft['others'][number]>) {
    onChange({
      ...value,
      others: others.map((row, i) => (i === index ? { ...row, ...part } : row)),
    });
  }

  return (
    <div className="space-y-5">
      <fieldset
        aria-invalid={errors.lines ? true : undefined}
        aria-describedby={errors.lines ? errorId : undefined}
        className="@container min-w-0"
      >
        <legend className="mb-2 font-semibold">Services</legend>
        {services.length === 0 && (
          <p className="text-quiet">No OPD services on the price list yet.</p>
        )}
        <ul className="grid gap-2 @xl:grid-cols-2">
          {services.map((service) => (
            <ServiceTick
              key={service.id}
              service={service}
              qty={quantities[service.id]}
              onChange={(qty) => setQuantity(service.id, qty)}
              error={errors[`lines.${ticked.indexOf(service)}.qty`]}
            />
          ))}
        </ul>
        <FieldError id={errorId}>{errors.lines}</FieldError>
      </fieldset>
      {others.map((row, i) => {
        const line = `lines.${ticked.length + i}`;
        return (
          <div
            key={i}
            role="group"
            aria-label={`Other item ${i + 1}`}
            className="grid gap-x-3 gap-y-4 sm:grid-cols-[1fr_160px] sm:gap-y-1"
          >
            <TextField
              label="Other item"
              maxLength={200}
              autoFocus
              value={row.description}
              onChange={(event) => changeOther(i, { description: event.target.value })}
              error={errors[`${line}.description`]}
            />
            <MoneyInput
              label="Amount"
              value={row.amount}
              onChange={(amount) => changeOther(i, { amount })}
              error={errors[`${line}.amount`]}
            />
            <TextButton
              className="justify-self-start"
              onClick={() =>
                onChange({ ...value, others: others.filter((_, j) => j !== i) })
              }
            >
              Remove this item
            </TextButton>
          </div>
        );
      })}
      <TextButton
        onClick={() =>
          onChange({ ...value, others: [...others, { description: '', amount: '' }] })
        }
      >
        {others.length === 0 ? 'Add other item' : 'Add one more item'}
      </TextButton>
    </div>
  );
}

function ServiceTick({
  service: { name, pricePaise },
  qty,
  onChange,
  error,
}: {
  service: Service;
  /** Undefined while it is not ticked. */
  qty: string | undefined;
  onChange: (qty: string | undefined) => void;
  error?: string;
}) {
  const errorId = useId();
  const isTicked = qty !== undefined;
  return (
    <li>
      <div className="flex min-h-12 items-center rounded-lg border border-edge bg-white has-[input:checked]:border-accent has-[input:checked]:bg-tint has-[input:checked]:inset-ring has-[input:checked]:inset-ring-accent">
        <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-3.5 py-2.5 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
          <input
            type="checkbox"
            checked={isTicked}
            onChange={(event) => onChange(event.target.checked ? '1' : undefined)}
            className="size-5 shrink-0 accent-accent focus-visible:outline-none"
          />
          <span className="min-w-0 wrap-break-word">{name}</span>
          <span className="ml-auto text-small whitespace-nowrap text-quiet tabular-nums">
            {formatINR(pricePaise)}
          </span>
        </label>
        {isTicked && (
          <span className="flex items-center gap-1.5 pr-1.5 text-quiet">
            <span aria-hidden>×</span>
            <input
              aria-label={`Quantity of ${name}`}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={qty}
              onChange={(event) => onChange(event.target.value)}
              onFocus={(event) => event.target.select()}
              className={`${inputClass} min-h-10! w-14! px-1! py-1! text-center text-ink tabular-nums`}
            />
          </span>
        )}
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </li>
  );
}
