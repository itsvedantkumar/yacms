'use client';

import { linkClass } from '@/components/button';
import { CashCheck } from '@/components/cash-check';
import { formatINR } from '@/domain/money';

type Props = {
  /** Cash taken minus cash given back. */
  cashPaise: number;
  /** Only this person's own payments are in the report. */
  isOwn: boolean;
};

/** The list is closed at first, and not every browser opens it for a link. */
function openPayments() {
  document.querySelector<HTMLDetailsElement>('#payments')!.open = true;
}

/** Says whether the cash in the drawer is what the report says. */
export function CashCount({ cashPaise, isOwn }: Props) {
  return (
    <CashCheck
      label="Cash counted"
      hint="Leave out what was in the drawer at the start of the day."
      expectedPaise={cashPaise}
      say={(difference) =>
        difference === 0 ? (
          <strong className="font-semibold text-ink">Matches</strong>
        ) : (
          <>
            <strong className="font-semibold text-danger">
              {formatINR(Math.abs(difference))} {difference < 0 ? 'short' : 'over'}
            </strong>
            . Check the{' '}
            <a href="#payments" onClick={openPayments} className={linkClass}>
              list of payments
            </a>
            .
            {isOwn &&
              difference < 0 &&
              ' Refunds the owner gave from your drawer are not on it.'}
          </>
        )
      }
    />
  );
}
