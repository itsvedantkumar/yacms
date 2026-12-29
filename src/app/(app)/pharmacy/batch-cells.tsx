import { StatusBadge } from '@/components/status-badge';
import { formatINR } from '@/domain/money';
import { formatExpiry } from '@/domain/stock';
import type { MedicineBatch } from '@/services/stock';

/* A batch looks the same in every list of the pharmacy. */

export function ExpiryCell({
  expiry,
  isExpired,
}: {
  expiry: string;
  isExpired: boolean;
}) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 tabular-nums max-md:justify-end">
      {formatExpiry(expiry)}
      {isExpired && <StatusBadge tone="bad">Expired</StatusBadge>}
    </span>
  );
}

type MrpProps = { batch: Pick<MedicineBatch, 'packMrpPaise' | 'packSize'> };

/** `₹120 for 10`, or `₹85 each` for what is not sold in packs. */
export function MrpCell({ batch: { packMrpPaise, packSize } }: MrpProps) {
  return (
    <span className="tabular-nums">
      {formatINR(packMrpPaise)}{' '}
      <span className="whitespace-nowrap">
        {packSize === 1 ? 'each' : `for ${packSize}`}
      </span>
    </span>
  );
}
