'use client';

import { formatINR } from '@/domain/money';
import type { PaymentMode } from '@/services/bills/money';
import { TextButton } from './button';
import { CashCheck } from './cash-check';
import { ChoiceCards } from './choice-cards';
import { TextField } from './field';
import { MODE_CHOICES } from './format';
import { MoneyInput } from './money-input';
import { moneyText, typedPaise } from './money-text';

export type PaymentDraft = {
  mode: PaymentMode;
  /** As typed. `null` until then: whatever is left to pay, also when that changes. */
  amount: string | null;
  reference: string;
};
/** As an action gets it; `paymentSchema` reads it. */
export type PaymentInput = PaymentDraft & { amount: string };
const NEW_PAYMENT: PaymentDraft = { mode: 'cash', amount: null, reference: '' };
/** The first value for `useState`: all of it in cash. */
export const ONE_PAYMENT: PaymentDraft[] = [NEW_PAYMENT];

type Props = {
  duePaise: number;
  value: PaymentDraft[];
  onChange: (value: PaymentDraft[]) => void;
  /** `form.errors` of the action, whose input has `payments: paymentsInput(…)`. */
  errors: Record<string, string>;
  /** One payment only, without "Split the payment". */
  single?: boolean;
  /** Where the choices stand right below the amount and need no name. */
  isLegendHidden?: boolean;
  /** The first box has the focus, because someone asked for these. */
  startsAtAmount?: boolean;
};

/** Mode, amount and reference; more than one when the patient pays in several ways. */
export function PaymentFields({
  duePaise,
  value,
  onChange,
  errors,
  single,
  isLegendHidden = false,
  startsAtAmount = false,
}: Props) {
  const amounts = shownAmounts(value, duePaise);
  const leftPaise = duePaise - sumPaise(amounts);
  const isSplit = value.length > 1;

  function change(index: number, part: Partial<PaymentDraft>) {
    onChange(value.map((row, i) => (i === index ? { ...row, ...part } : row)));
  }
  return (
    <div className="space-y-5">
      {value.map((row, i) => (
        <div
          key={i}
          role={isSplit ? 'group' : undefined}
          aria-label={isSplit ? `Payment ${i + 1}` : undefined}
          className="space-y-5 not-first:border-t not-first:border-line not-first:pt-5"
        >
          <ChoiceCards
            legend={isSplit ? `Payment ${i + 1} mode` : 'Payment mode'}
            choices={MODE_CHOICES}
            look="tiles"
            isLegendHidden={isLegendHidden && !isSplit}
            value={row.mode}
            onChange={(mode) => change(i, { mode })}
          />
          <MoneyInput
            label="Amount received"
            autoFocus={i === 0 && startsAtAmount}
            value={amounts[i]!}
            onChange={(amount) => change(i, { amount })}
            error={
              errors[`payments.${i}.amount`] ??
              (i === 0 ? (errors.amount ?? errors.payments) : undefined)
            }
          />
          {row.mode === 'cash' ? (
            <CashCheck
              label="Cash given by patient"
              hint="Optional, shows the change"
              expectedPaise={typedPaise(amounts[i]!)}
              say={sayChange}
            />
          ) : (
            <TextField
              label="Reference number"
              optional
              maxLength={100}
              value={row.reference}
              onChange={(event) => change(i, { reference: event.target.value })}
              error={errors[`payments.${i}.reference`]}
            />
          )}
          {i > 0 && (
            <TextButton onClick={() => onChange(value.filter((_, j) => j !== i))}>
              Remove payment {i + 1}
            </TextButton>
          )}
        </div>
      ))}
      {leftPaise > 0 && (
        <p className="text-quiet tabular-nums" role="status">
          Balance after this: {formatINR(leftPaise)}
        </p>
      )}
      {!single && value.length < MODE_CHOICES.length && (
        <TextButton onClick={() => onChange([...value, NEW_PAYMENT])}>
          {isSplit ? 'Add another payment' : 'Split the payment'}
        </TextButton>
      )}
    </div>
  );
}

const sayChange = (paise: number) =>
  paise < 0 ? (
    `${formatINR(-paise)} short`
  ) : (
    <strong className="font-semibold text-ink">
      {paise === 0 ? 'No change to return' : `Give back ${formatINR(paise)}`}
    </strong>
  );

/** The `payments` of the action's input, read by `z.array(paymentSchema)`. */
export function paymentsInput(value: PaymentDraft[], duePaise: number): PaymentInput[] {
  const amounts = shownAmounts(value, duePaise);
  return value
    .map((row, i) => ({ ...row, amount: amounts[i]!.trim() }))
    .map((row) => (row.mode === 'cash' ? { ...row, reference: '' } : row))
    .filter(({ amount }) => !/^[0.]*$/.test(amount));
}

function shownAmounts(value: PaymentDraft[], duePaise: number): string[] {
  let leftPaise = duePaise - sumPaise(value.map((row) => row.amount ?? ''));
  return value.map(({ amount }) => {
    if (amount !== null) return amount;
    const text = moneyText(Math.max(leftPaise, 0));
    leftPaise = 0;
    return text;
  });
}

const sumPaise = (amounts: string[]) =>
  amounts.reduce((sum, amount) => sum + typedPaise(amount), 0);
