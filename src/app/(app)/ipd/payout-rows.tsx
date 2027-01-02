import { AmountLine } from '@/components/amount-line';
import { formatDateTimeNarrow } from '@/components/format';
import { Notice } from '@/components/notice';
import { formatINR } from '@/domain/money';
import type { PayoutSplit } from '@/services/payouts';

/** What the rows are measured against. */
export type PayoutTotal = { paise: number; isFinal: boolean };

/** When the rows are more than the bill, by this much. */
export const tooMuchText = (paise: number, isFinal: boolean) =>
  `The rows are ${formatINR(paise)} more than the ${isFinal ? 'bill' : 'total so far'}.`;

/** Who gets what of a stay's bill. For screens only: what is around it is never printed. */
export function PayoutRows({
  split: { rows, clinicPaise, isFinal },
  clinicName,
}: {
  split: PayoutSplit;
  clinicName: string;
}) {
  return (
    <>
      {rows.map(({ id, headName, doctorName, amountPaise }) => (
        <AmountLine
          key={id}
          label={doctorName === null ? headName : `${headName}, ${doctorName}`}
          paise={amountPaise}
        />
      ))}
      {clinicPaise < 0 ? (
        <div className="py-2">
          <Notice>
            {tooMuchText(-clinicPaise, isFinal)} The owner must correct the split.
          </Notice>
        </div>
      ) : (
        <AmountLine label={clinicName} paise={clinicPaise} isResult />
      )}
    </>
  );
}

export function PayoutNote({
  split: { savedByName, savedAt },
  canChange,
}: {
  split: PayoutSplit;
  canChange: boolean;
}) {
  return (
    <p className="text-small text-quiet">
      Never printed. Saved by {savedByName}, {formatDateTimeNarrow(savedAt)}.
      {!canChange && ' Only the owner can change it.'}
    </p>
  );
}
