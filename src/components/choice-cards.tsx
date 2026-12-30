'use client';

import { useId, useRef } from 'react';
import { FieldError, Select } from './field';
import { useEarlyInput } from './use-early-input';

export type Choice<Value extends string = string> = {
  value: Value;
  label: string;
  /** Quiet text at the right end, such as a price or "Full 20/20". */
  end?: string;
  disabled?: boolean;
};

type Props<Value extends string> = {
  legend: string;
  choices: readonly Choice<Value>[];
  /** With `onChange`; leave both out for a plain form field with `defaultValue`. */
  value?: Value | null;
  onChange?: (value: Value) => void;
  defaultValue?: Value;
  /** Needed only when the form is sent as FormData. */
  name?: string;
  /** Three stand side by side on a phone too, so their labels must be one short word. */
  columns?: 1 | 2 | 3;
  /** `tiles`: four short words in a row without circles, such as how it is paid. */
  look?: 'cards' | 'tiles';
  /** Only for screen readers, where the choices say enough. */
  isLegendHidden?: boolean;
  error?: string;
  /** On a phone show a dropdown instead. For long lists such as doctors. */
  selectOnPhone?: boolean;
};

const COLUMNS = {
  1: 'grid',
  2: 'grid grid-cols-2',
  // Tight on a phone: "Female" and its circle just fit in a third of the smallest one.
  3: 'grid grid-cols-3 max-sm:gap-1.5 max-sm:*:gap-1.5 max-sm:*:px-1',
};
/** With a text at the end, two do not fit next to each other on a phone. */
const TWO_WITH_END = 'grid sm:grid-cols-2';

const CARD =
  'group flex min-h-control cursor-pointer items-center gap-2.5 rounded-md border border-edge bg-surface px-3 py-2 text-control hover:bg-hover in-aria-invalid:not-has-checked:not-has-disabled:border-danger has-checked:border-accent has-checked:bg-tint has-checked:font-medium has-checked:text-accent-dark has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:border-line has-disabled:bg-page has-disabled:text-quiet';
const TILE =
  'relative grid h-12 cursor-pointer place-items-center rounded-md border border-edge bg-surface text-control font-medium hover:bg-hover in-aria-invalid:not-has-checked:border-danger has-checked:border-accent has-checked:bg-tint has-checked:text-accent-dark has-checked:inset-ring has-checked:inset-ring-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent';
const CIRCLE =
  'size-5 shrink-0 appearance-none rounded-full border-2 border-edge bg-surface checked:border-6 checked:border-accent focus-visible:outline-none disabled:border-line-strong disabled:bg-page';
const NO_CIRCLE =
  'absolute inset-0 cursor-pointer appearance-none focus-visible:outline-none';

/** Choose one of a few. Use `SelectField` for long lists. */
export function ChoiceCards<Value extends string>({
  legend,
  choices,
  value,
  onChange,
  defaultValue,
  name,
  columns = 1,
  look = 'cards',
  isLegendHidden = false,
  error,
  selectOnPhone = false,
}: Props<Value>) {
  const id = useId();
  const ref = useRef<HTMLFieldSetElement>(null);
  useEarlyInput(ref);
  const hasEnd = choices.some((choice) => choice.end);
  const isTiles = look === 'tiles';
  const grid = isTiles
    ? 'grid grid-flow-col auto-cols-fr'
    : columns === 2 && hasEnd
      ? TWO_WITH_END
      : COLUMNS[columns];
  const errorId = error ? `${id}-error` : undefined;
  return (
    <fieldset
      ref={ref}
      role="radiogroup"
      aria-describedby={errorId}
      aria-invalid={error ? true : undefined}
      className="min-w-0"
    >
      <legend className={isLegendHidden ? 'sr-only' : 'mb-1.5 text-small font-medium'}>
        {legend}
      </legend>
      {selectOnPhone && (
        <div className="md:hidden">
          <Select
            aria-label={legend}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            value={value ?? ''}
            onChange={(event) => onChange?.(event.target.value as Value)}
          >
            <option value="" disabled>
              Choose
            </option>
            {choices.map((choice) => (
              <option key={choice.value} value={choice.value} disabled={choice.disabled}>
                {[choice.label, choice.end].filter(Boolean).join(', ')}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div className={`gap-2 ${grid} ${selectOnPhone ? 'max-md:hidden' : ''}`}>
        {choices.map((choice) => (
          <label key={choice.value} className={isTiles ? TILE : CARD}>
            <input
              type="radio"
              name={name ?? id}
              value={choice.value}
              disabled={choice.disabled}
              {...(onChange
                ? {
                    checked: value === choice.value,
                    onChange: () => onChange(choice.value),
                  }
                : { defaultChecked: defaultValue === choice.value })}
              className={isTiles ? NO_CIRCLE : CIRCLE}
            />
            {isTiles ? (
              choice.label
            ) : (
              // Where both do not fit, the end goes below the label.
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 wrap-break-word">{choice.label}</span>
                {choice.end && (
                  <span className="text-small text-quiet tabular-nums group-has-checked:text-ink group-has-disabled:font-medium">
                    {choice.end}
                  </span>
                )}
              </span>
            )}
          </label>
        ))}
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  );
}
