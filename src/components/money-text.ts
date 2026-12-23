import { rupeesToPaise } from '@/domain/money';

/** For live totals: zero while the box is empty or not yet an amount. */
export function typedPaise(text: string): number {
  try {
    return rupeesToPaise(text);
  } catch {
    return 0;
  }
}

/** Paise as text for a `MoneyInput`: `500` or `500.50`. */
export function moneyText(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}
