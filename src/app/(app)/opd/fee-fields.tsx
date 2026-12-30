'use client';

import { type FormEvent, useState } from 'react';
import { BillSummary, previewBill } from '@/components/bill-summary';
import { Button, TextButton } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import {
  DiscountFields,
  type DiscountDraft,
  NO_DISCOUNT,
} from '@/components/discount-fields';
import { typedPaise } from '@/components/money-text';
import { Panel } from '@/components/panel';
import {
  ONE_PAYMENT,
  type PaymentDraft,
  PaymentFields,
  type PaymentInput,
  paymentsInput,
} from '@/components/payment-fields';
import { useRequestId } from '@/components/use-form';
import type { ComputedBill } from '@/domain/billing';
import { formatINR } from '@/domain/money';
import type { Service } from '@/services/catalog';
import {
  itemErrors,
  type ItemLine,
  itemLines,
  type ItemsDraft,
  type LineDraft,
  NO_ITEMS,
  toBillLines,
} from './items';
import { ItemsFields } from './items-fields';

type Extras = { items: ItemsDraft; discount: DiscountDraft };
type Consultation = { label: string; paise: number };

export type VisitFeeDraft = {
  services: Service[];
  consultation: Consultation;
  lines: ItemLine[];
  bill: ComputedBill;
  /** What is wrong with the discount, which `bill` then leaves out. */
  discountError?: string;
  extras: Extras;
  setExtras: (extras: Extras) => void;
  payments: PaymentDraft[];
  setPayments: (payments: PaymentDraft[]) => void;
  /** The money part of the action's input. */
  input: {
    requestId: string;
    lines: LineDraft[];
    discount: string;
    discountReason: string;
    payments: PaymentInput[];
  };
};

/** The consultation and what comes on top of it: everything typed about the money. */
export function useVisitFee(
  services: Service[],
  consultation: Consultation,
  doctorId?: number
): VisitFeeDraft {
  const requestId = useRequestId();
  const [extras, setExtras] = useState<Extras>({
    items: NO_ITEMS,
    discount: NO_DISCOUNT,
  });
  const [payments, setPayments] = useState(ONE_PAYMENT);
  const lines = itemLines(extras.items, services, doctorId);
  const paise = [consultation.paise, ...lines.map((line) => line.paise)];
  const { bill, error } = previewBill(toBillLines(paise), extras.discount.amount);
  return {
    services,
    consultation,
    lines,
    bill,
    discountError: error,
    extras,
    setExtras,
    payments,
    setPayments,
    input: {
      requestId,
      lines: lines.map((line) => line.input),
      discount: extras.discount.amount,
      discountReason: extras.discount.reason,
      payments: paymentsInput(payments, bill.totalPaise),
    },
  };
}

type Props = {
  fee: VisitFeeDraft;
  errors: Record<string, string>;
  /** False for "Book only": the fee is shown, and paid at the visit. */
  isCollected?: boolean;
};

export function FeeFields({ fee, errors, isCollected = true }: Props) {
  const [isAdding, setIsAdding] = useState(false);
  const { bill, lines, consultation, extras } = fee;
  const hasExtras = lines.length > 0 || bill.discountPaise > 0;
  return (
    <>
      <div className="space-y-1">
        <Panel>
          <LineList lines={[consultation, ...lines]} />
          <BillSummary
            bill={bill}
            label={isCollected && bill.totalPaise > 0 ? 'Fee to collect' : 'Fee'}
          />
        </Panel>
        {isCollected && (
          <TextButton onClick={() => setIsAdding(true)}>
            {hasExtras ? 'Change items or discount' : 'Add item or discount'}
          </TextButton>
        )}
      </div>
      {isCollected && bill.totalPaise > 0 && (
        <PaymentFields
          duePaise={bill.totalPaise}
          value={fee.payments}
          onChange={fee.setPayments}
          errors={errors}
        />
      )}
      {isAdding && (
        <Dialog title="Add item or discount" onClose={() => setIsAdding(false)}>
          <ExtrasForm
            services={fee.services}
            consultationPaise={consultation.paise}
            initial={extras}
            onClose={() => setIsAdding(false)}
            onDone={(next) => {
              fee.setExtras(next);
              setIsAdding(false);
            }}
          />
        </Dialog>
      )}
    </>
  );
}

function LineList({ lines }: { lines: Pick<ItemLine, 'label' | 'paise'>[] }) {
  return (
    <ul className="mb-3 grid gap-1 border-b border-line pb-3 tabular-nums">
      {lines.map(({ label, paise }, i) => (
        <li key={i} className="flex justify-between gap-4">
          <span className="min-w-0 wrap-break-word">{label}</span>
          <span>{formatINR(paise)}</span>
        </li>
      ))}
    </ul>
  );
}

function ExtrasForm({
  services,
  consultationPaise,
  initial,
  onDone,
  onClose,
}: {
  services: Service[];
  consultationPaise: number;
  initial: Extras;
  onDone: (extras: Extras) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState(initial.items);
  const [discount, setDiscount] = useState(initial.discount);
  const [isChecked, setIsChecked] = useState(false);

  const lines = itemLines(items, services);
  const paise = [consultationPaise, ...lines.map((line) => line.paise)];
  const { bill, error } = previewBill(toBillLines(paise), discount.amount);
  const errors = extrasErrors(lines, bill, discount, error);
  const shown = isChecked ? errors : {};

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // In React this form sits inside the form of the page.
    event.stopPropagation();
    setIsChecked(true);
    if (Object.keys(errors).length === 0) onDone({ items, discount });
  }
  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <ItemsFields services={services} value={items} onChange={setItems} errors={shown} />
      <DiscountFields
        value={discount}
        onChange={setDiscount}
        error={error ?? shown.discount}
        reasonError={shown.discountReason}
      />
      <div className="border-t border-line pt-4">
        <BillSummary bill={bill} label="Fee to collect" />
      </div>
      <DialogButtons>
        <Button type="submit" variant="primary">
          Done
        </Button>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}

/** Told here already, because the server's answer comes after this window has closed. */
function extrasErrors(
  lines: ItemLine[],
  bill: ComputedBill,
  discount: DiscountDraft,
  discountError?: string
): Record<string, string> {
  const errors = itemErrors(lines);
  if (discountError) errors.discount = discountError;
  else if (discount.amount.trim() && typedPaise(discount.amount) === 0) {
    errors.discount = 'Enter an amount like 100, or remove the discount.';
  }
  if (bill.discountPaise > 0 && !discount.reason.trim()) {
    errors.discountReason = 'Write the reason for the discount.';
  }
  return errors;
}
