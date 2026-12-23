import type { BillRow } from '@/services/bills/views';

const TONES = {
  good: 'border-[#9cc7ab] bg-[#e9f5ed] text-[#17572d]',
  warn: 'border-warn-line bg-warn-tint text-warn',
  bad: 'border-[#e5b5b1] bg-danger-tint text-danger-dark',
  quiet: 'border-line bg-page text-quiet',
};
export type Tone = keyof typeof TONES;

/** A status always has words; the colour only helps to spot it. */
export function StatusBadge({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span
      className={`inline-block rounded-md border px-2 py-px text-small font-semibold whitespace-nowrap no-underline ${TONES[tone]}`}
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
