'use client';

import { type ReactNode, useState } from 'react';
import { BillSummary, previewBill } from '@/components/bill-summary';
import { DiscountFields, NO_DISCOUNT } from '@/components/discount-fields';
import { FormError } from '@/components/form-error';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { ONE_PAYMENT, PaymentFields, paymentsInput } from '@/components/payment-fields';
import { Split } from '@/components/split';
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
    <form onSubmit={form.onSubmit}>
      <Split
        mode="stack"
        pane={
          <>
            <Panel className="space-y-3">
              <div className="space-y-1">
                <BillSummary bill={bill} />
                {depositsPaise > 0 && (
                  <>
                    <AmountLine label="Deposits" paise={-depositsPaise} />
                    <AmountLine
                      label={duePaise < 0 ? 'Refund due' : 'Balance due'}
                      paise={Math.abs(duePaise)}
                      isResult
                    />
                  </>
                )}
              </div>
              {canDiscount && (
                // It ends with a text button, which is taller than its words.
                <div className="-mb-2">
                  <DiscountFields
                    value={discount}
                    onChange={setDiscount}
                    error={error ?? form.errors.discount}
                    reasonError={form.errors.discountReason}
                  />
                </div>
              )}
            </Panel>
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
          </>
        }
      >
        {children}
      </Split>
    </form>
  );
}
