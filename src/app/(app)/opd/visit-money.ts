import type { Visit } from '@/services/appointments';

/**
 * What can be asked for this visit now: the fee without a bill, or the rest of its bill.
 * Nothing while the bill waits for the end of a stay in IPD.
 */
export function owedForVisit({ status, bill, feePaise }: Visit): number {
  if (status === 'cancelled') return 0;
  if (!bill) return feePaise;
  if (bill.status !== 'issued' || bill.onIpdAccount) return 0;
  return Math.max(0, bill.balancePaise);
}
