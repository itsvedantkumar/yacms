import { ValidationError } from './errors';

/** Pharmacy stock rules shared by the server and the forms. */

type Batch = { packSize: number; packMrpPaise: number; qtyOnHand: number };

/**
 * Which batches a sale takes from and what each part costs. The batches come in selling
 * order: earliest expiry first. With too little stock it ends at the last unit there is.
 */
export function splitAcrossBatches<B extends Batch>(
  batches: readonly B[],
  qty: number
): { batch: B; qty: number; grossPaise: number }[] {
  const parts = [];
  let left = qty;
  for (const batch of batches) {
    if (left <= 0) break;
    const taken = Math.min(left, batch.qtyOnHand);
    left -= taken;
    // From the pack price, so that a full pack costs exactly its MRP.
    const grossPaise = Math.round((taken * batch.packMrpPaise) / batch.packSize);
    parts.push({ batch, qty: taken, grossPaise });
  }
  return parts;
}

/** The pack size of the batch that the next unit comes from, once `qty` is sold. */
export function nextPackSize(batches: readonly Batch[], qty: number): number {
  let left = qty;
  for (const { packSize, qtyOnHand } of batches) {
    if (left < qtyOnHand) return packSize;
    left -= qtyOnHand;
  }
  return batches.at(-1)?.packSize ?? 1;
}

/**
 * `2 packs of 10 + 5 tablets`, for parts from `splitAcrossBatches`. Empty below one
 * pack, and for what is not sold in packs, such as single bottles.
 */
export function inPacks(
  parts: readonly { batch: Batch; qty: number }[],
  unit: string
): string {
  const qtyBySize = new Map<number, number>();
  for (const { batch, qty } of parts) {
    qtyBySize.set(batch.packSize, (qtyBySize.get(batch.packSize) ?? 0) + qty);
  }
  const words: string[] = [];
  let loose = 0;
  for (const [size, qty] of qtyBySize) {
    const packs = size > 1 ? Math.floor(qty / size) : 0;
    loose += qty - packs * size;
    if (packs > 0) words.push(`${packs} ${packs === 1 ? 'pack' : 'packs'} of ${size}`);
  }
  if (words.length > 0 && loose > 0) words.push(countUnits(loose, unit));
  return words.join(' + ');
}

/** What stock is counted in. */
export const MEDICINE_UNITS = [
  'tablet',
  'capsule',
  'bottle',
  'tube',
  'vial',
  'ampoule',
  'sachet',
  'strip',
  'piece',
  'ml',
] as const;
export type MedicineUnit = (typeof MEDICINE_UNITS)[number];

/** The GST rates a medicine can have, in basis points as `medicines.gst_rate_bp`. */
export const GST_RATES = [0, 500, 1800];

/** `1 tablet`, `1,250 tablets`, `50 ml` */
export function countUnits(qty: number, unit: string): string {
  return `${qty.toLocaleString('en-IN')} ${unitWord(qty, unit)}`;
}

/** The word alone, for next to a box with the number. */
export function unitWord(qty: number, unit: string): string {
  return qty === 1 || unit === 'ml' ? unit : `${unit}s`;
}

/** Reads the month and year printed on a pack, and returns the last day of that month. */
export function parseExpiry(text: string): string {
  const printed = parseMonth(text);
  if (!printed) {
    throw new ValidationError('Enter the month and year, like 02/2027.', 'expiry');
  }
  // Day 0 of the next month.
  return isoDay(printed.year, printed.month, 0);
}

/** The same for the month a pack was made in, as its first day. */
export function parseMfgMonth(text: string): string {
  const printed = parseMonth(text);
  // Unlike a wrong expiry, a year such as 0225 would pass as long ago.
  if (!printed || printed.year < 2000) {
    throw new ValidationError('Enter the month and year, like 02/2025.', 'mfgDate');
  }
  return isoDay(printed.year, printed.month - 1, 1);
}

function parseMonth(text: string): { month: number; year: number } | null {
  const [, typedMonth, typedYear = ''] =
    /^(\d{1,2})\s*[/.-]?\s*(\d{4}|\d{2})$/.exec(text.trim()) ?? [];
  const month = Number(typedMonth);
  if (!(month >= 1 && month <= 12)) return null;
  return { month, year: Number(typedYear) + (typedYear.length === 2 ? 2000 : 0) };
}

/** `monthIndex` counts from 0, as in `Date`. */
const isoDay = (year: number, monthIndex: number, day: number) =>
  new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);

/** `2027-02-28` as `02/2027`, the way packs and bills show it. */
export function formatExpiry(isoDate: string): string {
  return `${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`;
}
