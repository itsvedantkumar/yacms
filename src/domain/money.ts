import { ToWords } from 'to-words/en-IN';
import { ValidationError } from './errors';

/** Reads a typed amount such as `500`, `500.5` or `1,250.00`. */
export function rupeesToPaise(input: string): number {
  const [whole = '', fraction = '00', ...rest] = input.trim().split('.');
  if (rest.length > 0 || !isWholeNumber(whole) || !/^\d{1,2}$/.test(fraction)) {
    throw new ValidationError('Enter an amount like 500 or 1,250.50.');
  }
  const paise = Number(whole.replaceAll(',', '')) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) {
    throw new ValidationError('This amount is too large.');
  }
  return paise;
}

/** Digits, or comma groups in either style: `1,25,000` or `125,000`. */
function isWholeNumber(text: string): boolean {
  if (!text.includes(',')) return /^\d+$/.test(text);
  const [first = '', ...groups] = text.split(',');
  const last = groups.pop() ?? '';
  return (
    /^\d{1,3}$/.test(first) &&
    groups.every((group) => /^\d{2,3}$/.test(group)) &&
    /^\d{3}$/.test(last)
  );
}

const inr = (fractionDigits: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
const wholeRupees = inr(0);
const rupeesAndPaise = inr(2);

/** The word joiner keeps the line from breaking between the minus and the rupee sign. */
const MINUS = '\u2212\u2060';

/** `₹1,250`, or `₹1,250.50` when there are paise; below zero with a minus in front. */
export function formatINR(paise: number): string {
  const format = paise % 100 === 0 ? wholeRupees : rupeesAndPaise;
  return `${paise < 0 ? MINUS : ''}${format.format(Math.abs(paise) / 100)}`;
}

const words = new ToWords();

/** `Five Hundred Rupees Only` */
export function amountInWords(paise: number): string {
  return words.convert(paise / 100, { currency: true });
}
