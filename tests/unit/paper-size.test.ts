import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { BILL, RECEIPT } from '@/app/(site)/style-guide/samples';
import { BillDocument } from '@/components/bill-document';
import { PaymentDocument } from '@/components/payment-document';
import type { PaymentView } from '@/services/bills';

const sizeOf = (html: string) => /data-paper="(\w+)"/.exec(html)?.[1];

test('only the bill of a stay is a quarter sheet', () => {
  const types = ['ipd', 'opd', 'pharmacy', 'lab'] as const;
  const sizes = types.map((type) =>
    sizeOf(
      renderToStaticMarkup(
        BillDocument({ view: { ...BILL, bill: { ...BILL.bill, type } } })
      )
    )
  );
  expect(sizes).toEqual(['quarter', 'a5', 'a5', 'a5']);
});

test('money for a stay is on a quarter sheet, whether paid or given back', () => {
  const deposit = { admissionId: 7, billId: null };
  const sizeFor = (
    payment: Partial<PaymentView['payment']>,
    billType: PaymentView['billType']
  ) =>
    sizeOf(
      renderToStaticMarkup(
        PaymentDocument({
          view: { ...RECEIPT, payment: { ...RECEIPT.payment, ...payment }, billType },
        })
      )
    );
  expect(sizeFor(deposit, null)).toBe('quarter');
  expect(sizeFor({ ...deposit, kind: 'refund' }, null)).toBe('quarter');
  // On the final bill, after discharge.
  expect(sizeFor({ admissionId: 7 }, 'ipd')).toBe('quarter');
  expect(sizeFor({ kind: 'refund' }, 'ipd')).toBe('quarter');
  expect(sizeFor({}, 'opd')).toBe('a5');
  expect(sizeFor({ kind: 'refund' }, 'pharmacy')).toBe('a5');
});
