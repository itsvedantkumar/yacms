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
  error?: string;
  /** On a phone show a dropdown instead. For long lists such as doctors. */
  selectOnPhone?: boolean;
};

const COLUMNS = {
  1: 'grid',
  2: 'grid grid-cols-2',
  // Each as wide as its word needs: three equal columns would cut off "Female".
  3: 'flex flex-wrap *:flex-auto max-sm:*:gap-1.5 max-sm:*:px-2 sm:grid sm:grid-cols-3',
};
/** With a text at the end, two do not fit next to each other on a phone. */
const TWO_WITH_END = 'grid sm:grid-cols-2';

/** Choose one of a few. Use `SelectField` for long lists. */
export function ChoiceCards<Value extends string>({
  legend,
  choices,
  value,
  onChange,
  defaultValue,
  name,
  columns = 1,
  error,
  selectOnPhone = false,
}: Props<Value>) {
  const id = useId();
  const ref = useRef<HTMLFieldSetElement>(null);
  useEarlyInput(ref);
  const hasEnd = choices.some((choice) => choice.end);
  const grid = columns === 2 && hasEnd ? TWO_WITH_END : COLUMNS[columns];
  const errorId = error ? `${id}-error` : undefined;
  return (
    <fieldset
      ref={ref}
      role="radiogroup"
      aria-describedby={errorId}
      aria-invalid={error ? true : undefined}
      className="min-w-0"
    >
      <legend className="mb-2 font-semibold">{legend}</legend>
      {selectOnPhone && (
        <div className="md:hidden">
          <Select
            aria-label={legend}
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
          <label
            key={choice.value}
            className="group flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-edge bg-white px-3.5 py-2.5 has-checked:border-accent has-checked:bg-tint has-checked:inset-ring has-checked:inset-ring-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:border-line has-disabled:bg-[#eef1f1] has-disabled:text-[#5d6a6f]"
          >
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
              className="size-5 shrink-0 appearance-none rounded-full border-2 border-edge bg-white checked:border-6 checked:border-accent focus-visible:outline-none disabled:border-[#b4bdc0] disabled:bg-[#eef1f1]"
            />
            {/* Where both do not fit, the end goes below the label. */}
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0 wrap-break-word">{choice.label}</span>
              {choice.end && (
                <span className="text-small text-quiet tabular-nums group-has-checked:text-ink group-has-disabled:font-semibold group-has-disabled:text-inherit">
                  {choice.end}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  );
}
