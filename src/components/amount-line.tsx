import { formatINR } from '@/domain/money';

type Props = {
  label: string;
  paise: number;
  /** A sum on the way to the result. */
  isStrong?: boolean;
  /** What it all comes to, below a line. */
  isResult?: boolean;
};

const RESULT = 'mt-2 border-t border-line pt-3 text-title font-semibold';

/** A label and its amount in a money box: "Paid", "Balance due". */
export function AmountLine({ label, paise, isStrong, isResult }: Props) {
  const look = isResult ? RESULT : isStrong ? 'font-semibold' : '';
  return (
    <p className={`flex justify-between gap-4 tabular-nums ${look}`}>
      <span className={look ? '' : 'text-quiet'}>{label}</span>{' '}
      <span>{formatINR(paise)}</span>
    </p>
  );
}
