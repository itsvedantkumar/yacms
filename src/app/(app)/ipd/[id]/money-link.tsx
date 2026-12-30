import { Icon } from '@/components/icon';
import { StatusBadge, type Tone } from '@/components/status-badge';
import { formatINR } from '@/domain/money';

/** The `id` of the part with the money, which `MoneyLink` goes to. */
export const MONEY_ID = 'money';

export function balanceLabel(paise: number, isOpen: boolean): string {
  if (isOpen) return paise < 0 ? 'Deposit left' : 'To pay so far';
  return paise < 0 ? 'Refund due' : 'Balance due';
}

type Props = { balancePaise: number; isOpen: boolean };

/** Where the money of a stay stands, first in its card. */
export function BalanceHead({ balancePaise, isOpen }: Props) {
  // Money still to come is amber, money of the patient green.
  const tone: Tone = balancePaise > 0 ? 'warn' : balancePaise < 0 ? 'good' : 'quiet';
  return (
    <p className="grid justify-items-start gap-1.5">
      <StatusBadge tone={tone}>{balanceLabel(balancePaise, isOpen)}</StatusBadge>{' '}
      <span className="text-number font-semibold tabular-nums">
        {formatINR(Math.abs(balancePaise))}
      </span>
    </p>
  );
}

/** Where the money stands below the long lists, this says how much and goes there. */
export function MoneyLink({ balancePaise, isOpen }: Props) {
  return (
    <a
      href={`#${MONEY_ID}`}
      className="card hidden min-h-row items-center gap-2 px-gutter font-semibold tabular-nums hover:bg-hover stacked:flex"
    >
      {balanceLabel(balancePaise, isOpen)}{' '}
      <span className="ml-auto">{formatINR(Math.abs(balancePaise))}</span>
      <span className="rotate-90 text-quiet">
        <Icon name="chevron" />
      </span>
    </a>
  );
}
