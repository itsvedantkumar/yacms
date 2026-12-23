import { formatINR } from '@/domain/money';

type Props = {
  label: string;
  paise: number;
  /** The result of the lines above it. */
  isStrong?: boolean;
};

export function AmountLine({ label, paise, isStrong = false }: Props) {
  return (
    <p
      className={`flex justify-between gap-4 tabular-nums ${isStrong ? 'text-[19px]/7 font-[650]' : ''}`}
    >
      <span className={isStrong ? '' : 'text-quiet'}>{label}</span>{' '}
      <span>{formatINR(paise)}</span>
    </p>
  );
}
