import { istDate } from '@/domain/dates';
import type { BillView } from '@/services/bills/views';
import { MODE_LABELS } from '../format';
import { CorrectModeButton } from './correct-mode';

type Props = {
  payment: Pick<
    BillView['payments'][number],
    | 'id'
    | 'receiptNo'
    | 'kind'
    | 'mode'
    | 'amountPaise'
    | 'reference'
    | 'createdAt'
    | 'correctedFrom'
  >;
  /** Has `money.reverse`. */
  mayCorrect: boolean;
};

/** How it was paid, for a table of payments. The owner can correct it the same day. */
export function PaymentModeCell({ payment, mayCorrect }: Props) {
  const { id, receiptNo, kind, mode, amountPaise, reference, correctedFrom } = payment;
  const isRefund = kind === 'refund';
  const isToday = istDate(payment.createdAt) === istDate();
  return (
    <>
      <span className="inline-flex flex-wrap gap-x-3 max-md:justify-end">
        {isRefund ? `Refund, ${MODE_LABELS[mode]}` : MODE_LABELS[mode]}
        {mayCorrect && !isRefund && isToday && (
          <CorrectModeButton payment={{ id, receiptNo, mode, amountPaise }} />
        )}
      </span>
      {reference && <div className="text-small text-quiet">{reference}</div>}
      {correctedFrom && (
        <div className="text-small text-quiet">
          Corrected from {MODE_LABELS[correctedFrom]}
        </div>
      )}
    </>
  );
}
