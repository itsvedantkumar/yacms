'use client';

import { useId } from 'react';
import { TextButton } from '@/components/button';
import { FieldError, TextField } from '@/components/field';
import { inputClass } from '@/components/input-class';
import { MoneyInput } from '@/components/money-input';
import { TickBox } from '@/components/tick-box';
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
        <legend className="mb-1.5 text-small font-medium">Services</legend>
        {services.length === 0 && (
          <p className="text-quiet">No OPD services on the price list yet.</p>
        )}
        <ul className="grid gap-2 @lg:grid-cols-2">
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
            className="grid gap-x-3 gap-y-4 sm:grid-cols-wide-narrow sm:gap-y-1"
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
      <TickBox
        label={name}
        end={formatINR(pricePaise)}
        checked={isTicked}
        onChange={(event) => onChange(event.target.checked ? '1' : undefined)}
      >
        {isTicked && (
          // Over the border of the tick box, which is no taller for it.
          <span className="-my-px -mr-px flex w-20 shrink-0 items-center gap-1.5 text-quiet">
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
              className={`${inputClass} text-right text-ink tabular-nums`}
            />
          </span>
        )}
      </TickBox>
      <FieldError id={errorId}>{error}</FieldError>
    </li>
  );
}
