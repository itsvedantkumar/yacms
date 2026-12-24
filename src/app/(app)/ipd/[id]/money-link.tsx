import { Icon } from '@/components/icon';
import { formatINR } from '@/domain/money';

/** The `id` of the part with the money, which `MoneyLink` goes to. */
export const MONEY_ID = 'money';

export function balanceLabel(paise: number, isOpen: boolean): string {
  if (isOpen) return paise < 0 ? 'Deposit left' : 'To pay so far';
  return paise < 0 ? 'Refund due' : 'Balance due';
}

type Props = { balancePaise: number; isOpen: boolean };

/** Where the money stands below the long lists, this says how much and goes there. */
export function MoneyLink({ balancePaise, isOpen }: Props) {
  return (
    <a
      href={`#${MONEY_ID}`}
      className="hidden min-h-control items-center gap-2 rounded-md border border-line bg-page px-3 font-semibold tabular-nums hover:bg-tint stacked:flex"
    >
      {balanceLabel(balancePaise, isOpen)}{' '}
      <span className="ml-auto">{formatINR(Math.abs(balancePaise))}</span>
      <span className="rotate-90 text-quiet">
        <Icon name="chevron" />
      </span>
    </a>
  );
}
