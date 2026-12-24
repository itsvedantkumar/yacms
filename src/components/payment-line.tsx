import { formatINR } from '@/domain/money';
import { MODE_LABELS } from './format';
import { typedPaise } from './money-text';
import type { PaymentInput } from './payment-fields';

type Props = {
  /** Of the text for screen readers, which describes the button below. */
  id: string;
  payments: PaymentInput[];
};

/**
 * The amount and the mode that a tap on the main button records. Only for the fixed bar
 * of a phone, where the boxes for them can still be below the screen.
 */
export function PaymentLine({ id, payments }: Props) {
  const typed = payments
    .map(({ mode, amount }) => ({ mode: MODE_LABELS[mode], paise: typedPaise(amount) }))
    .filter(({ paise }) => paise > 0);
  const total = formatINR(typed.reduce((sum, { paise }) => sum + paise, 0));
  const modes =
    typed.length === 1
      ? typed[0]!.mode
      : // A line never ends between a mode and its amount.
        typed.map(({ mode, paise }) => `${mode}\u00a0${formatINR(paise)}`).join(', ');
  return (
    <div className="hidden docked:block">
      <span id={id} className="sr-only">
        {typed.length > 0 && `Payment: ${total}, ${modes}`}
      </span>
      {typed.length > 0 && (
        <p
          aria-hidden
          data-payment-line
          className="mb-2 flex justify-between gap-4 tabular-nums"
        >
          <span className="font-semibold">{total}</span>
          <span className="text-right">{modes}</span>
        </p>
      )}
    </div>
  );
}
