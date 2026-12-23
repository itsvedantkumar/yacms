'use client';

import { type ReactNode, useState } from 'react';
import { BillSummary, previewBill } from '@/components/bill-summary';
import { DiscountFields, NO_DISCOUNT } from '@/components/discount-fields';
import { FormError } from '@/components/form-error';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { ONE_PAYMENT, PaymentFields, paymentsInput } from '@/components/payment-fields';
import { SubmitButton } from '@/components/submit-button';
import { useForm, useRequestId } from '@/components/use-form';
import type { BillLine } from '@/domain/billing';
import { AmountLine } from '../amount-line';
import { discharge } from './actions';

type Props = {
  admissionId: number;
  lines: BillLine[];
  taxed: boolean;
  depositsPaise: number;
  /** The list of what is billed. */
  children: ReactNode;
};

export function DischargeForm({
  admissionId,
  lines,
  taxed,
  depositsPaise,
  children,
}: Props) {
  const requestId = useRequestId();
  const [discount, setDiscount] = useState(NO_DISCOUNT);
  const [payments, setPayments] = useState(ONE_PAYMENT);
  const { bill, error } = previewBill(lines, discount.amount, taxed);
  const duePaise = bill.totalPaise - depositsPaise;
  const canDiscount = lines.some((line) => line.discountable);
  const form = useForm(discharge, {
    getInput: () => ({
      requestId,
      admissionId,
      discount: discount.amount,
      discountReason: discount.reason,
      payments: duePaise > 0 ? paymentsInput(payments, duePaise) : [],
    }),
  });
  return (
    <form
      onSubmit={form.onSubmit}
      className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_320px] md:gap-5 lg:grid-cols-[minmax(0,1fr)_400px]"
    >
      <div className="min-w-0">{children}</div>
      <Panel className="space-y-5">
        <div className="grid gap-1">
          <BillSummary bill={bill} />
          {depositsPaise > 0 && (
            <div className="mt-2 grid gap-1 border-t border-line pt-3">
              <AmountLine label="Deposits" paise={-depositsPaise} />
              <AmountLine
                label={duePaise < 0 ? 'Refund due' : 'Balance due'}
                paise={Math.abs(duePaise)}
                isStrong
              />
            </div>
          )}
        </div>
        {canDiscount && (
          <DiscountFields
            value={discount}
            onChange={setDiscount}
            error={error ?? form.errors.discount}
            reasonError={form.errors.discountReason}
          />
        )}
        {duePaise > 0 && (
          <PaymentFields
            duePaise={duePaise}
            value={payments}
            onChange={setPayments}
            errors={form.errors}
          />
        )}
        {duePaise < 0 && (
          <Notice>
            After this, the owner can give the money back on the final bill.
          </Notice>
        )}
        <FormError state={form.state} />
        <SubmitButton isPending={form.isPending} sticky>
          Discharge and make final bill
        </SubmitButton>
      </Panel>
    </form>
  );
}
