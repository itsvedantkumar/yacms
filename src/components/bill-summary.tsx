import { type BillLine, type ComputedBill, computeBill } from '@/domain/billing';
import { ValidationError } from '@/domain/errors';
import { formatINR } from '@/domain/money';
import { typedPaise } from './money-text';

/**
 * The totals while the bill is being typed. `error` says what is wrong with the
 * discount; the totals then leave it out. The server works everything out again.
 */
export function previewBill(
  lines: BillLine[],
  discountText = '',
  taxed = false
): { bill: ComputedBill; error?: string } {
  try {
    return { bill: computeBill(lines, typedPaise(discountText), taxed) };
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    return { bill: computeBill(lines, 0, taxed), error: error.message };
  }
}

type Props = {
  bill: Omit<ComputedBill, 'lines'>;
  /** Name of the total: "Fee to collect" or "Total". */
  label?: string;
};

/** Subtotal, discount, tax and round off, as far as there are any, and the total. */
export function BillSummary({ bill, label = 'Total' }: Props) {
  const parts = [
    { label: 'Discount', paise: -bill.discountPaise },
    { label: 'Round off', paise: bill.roundOffPaise },
  ].filter(({ paise }) => paise !== 0);
  return (
    <dl className="grid gap-1 tabular-nums">
      {parts.length > 0 && <Line label="Subtotal" paise={bill.subtotalPaise} />}
      {parts.map((part) => (
        <Line key={part.label} {...part} />
      ))}
      <div className="flex justify-between gap-4 text-title font-semibold not-first:mt-1 not-first:border-t not-first:border-line not-first:pt-2">
        <dt>{label}</dt>
        <dd aria-live="polite">{formatINR(bill.totalPaise)}</dd>
      </div>
      {bill.taxPaise > 0 && (
        <div className="flex justify-between gap-4 text-small text-quiet">
          <dt>GST in this total</dt>
          <dd>{formatINR(bill.taxPaise)}</dd>
        </div>
      )}
    </dl>
  );
}

function Line({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-quiet">{label}</dt>
      <dd>{formatINR(paise)}</dd>
    </div>
  );
}
