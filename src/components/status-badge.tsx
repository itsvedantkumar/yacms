import type { BillRow } from '@/services/bills/views';

const TONES = {
  good: 'bg-good-tint text-good',
  warn: 'bg-warn-tint text-warn',
  bad: 'bg-danger-tint text-danger-dark',
  quiet: 'bg-line-soft text-quiet',
};
export type Tone = keyof typeof TONES;

/** A status always has words; the colour only helps to spot it. */
export function StatusBadge({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span
      className={`inline-block rounded-sm px-2 py-0.5 text-small font-medium whitespace-nowrap no-underline ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

type Bill = Pick<
  BillRow,
  'status' | 'onIpdAccount' | 'totalPaise' | 'paidPaise' | 'balancePaise'
>;

/** Paid, Part paid, Not paid, Refund due, On IPD account or Cancelled. */
export function BillStatusBadge({ bill }: { bill: Bill }) {
  const [tone, label] = billStatus(bill);
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

function billStatus(bill: Bill): [Tone, string] {
  if (bill.status === 'cancelled') return ['quiet', 'Cancelled'];
  if (bill.onIpdAccount) return ['quiet', 'On IPD account'];
  if (bill.balancePaise < 0) return ['warn', 'Refund due'];
  if (bill.balancePaise === 0) return ['good', 'Paid'];
  return bill.paidPaise > 0 ? ['warn', 'Part paid'] : ['bad', 'Not paid'];
}
