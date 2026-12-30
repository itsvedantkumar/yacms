import type { BillRow } from '@/services/bills/views';

const TONES = {
  good: 'bg-good-tint text-good',
  /** Someone should look at it, such as money still to come. */
  warn: 'bg-warn-tint text-warn',
  /** Only for what is expired, out of stock or an error. */
  bad: 'bg-danger-tint text-danger-dark',
  quiet: 'bg-line-soft text-text',
};
export type Tone = keyof typeof TONES;

/** A status always has words; the colour only helps to spot it. */
export function StatusBadge({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 text-small leading-6 font-medium whitespace-nowrap tabular-nums no-underline ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

type Bill = Pick<BillRow, 'status' | 'onIpdAccount' | 'paidPaise' | 'balancePaise'>;

/** Paid, Part paid, Unpaid, Refund due, On IPD account or Cancelled. */
export function BillStatusBadge({ bill }: { bill: Bill }) {
  const [tone, label] = billStatus(bill);
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

/** The words are the same on paper. Money still to come is amber, never red. */
export function billStatus(bill: Bill): [Tone, string] {
  if (bill.status === 'cancelled') return ['quiet', 'Cancelled'];
  if (bill.onIpdAccount) return ['quiet', 'On IPD account'];
  if (bill.balancePaise < 0) return ['warn', 'Refund due'];
  if (bill.balancePaise === 0) return ['good', 'Paid'];
  return ['warn', bill.paidPaise > 0 ? 'Part paid' : 'Unpaid'];
}
