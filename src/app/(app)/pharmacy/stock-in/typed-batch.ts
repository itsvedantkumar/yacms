import { typedPaise } from '@/components/money-text';
import { formatINR } from '@/domain/money';
import { countUnits } from '@/domain/stock';
import { typedQuantity } from '../quantity';

/** One batch as it is printed on the pack, everything as typed. */
export type TypedBatch = {
  batchNo: string;
  mfgDate: string;
  expiry: string;
  packs: string;
  packSize: string;
  packMrp: string;
};

/** Until another size is typed, or known from the last delivery. */
export const usualPackSize = (unit: string) =>
  unit === 'tablet' || unit === 'capsule' ? '10' : '1';

/** `= 150 tablets, ₹6 each`, to check what was typed; empty until it can be counted. */
export function batchSum({ packs, packSize, packMrp }: TypedBatch, unit: string): string {
  const size = typedQuantity(packSize);
  const units = typedQuantity(packs) * size;
  if (units === 0) return '';
  const mrpPaise = typedPaise(packMrp);
  const each = mrpPaise > 0 ? `, ${formatINR(Math.round(mrpPaise / size))} each` : '';
  return `= ${countUnits(units, unit)}${each}`;
}
