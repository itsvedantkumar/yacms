import { expect, test } from 'vitest';
import { billStatus } from '@/components/status-badge';

const BILL = { status: 'issued', onIpdAccount: false } as const;

test('money still to come is amber, never red', () => {
  const statusOf = (paidPaise: number, balancePaise: number) =>
    billStatus({ ...BILL, paidPaise, balancePaise });
  expect(statusOf(0, 10_000)).toEqual(['warn', 'Unpaid']);
  expect(statusOf(2_000, 10_000)).toEqual(['warn', 'Part paid']);
  expect(statusOf(12_000, -2_000)).toEqual(['warn', 'Refund due']);
  expect(statusOf(12_000, 0)).toEqual(['good', 'Paid']);
});
