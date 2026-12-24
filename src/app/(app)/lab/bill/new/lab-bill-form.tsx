'use client';

import { useEffect, useRef, useState } from 'react';
import { BillSummary, previewBill } from '@/components/bill-summary';
import { TextButton } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { DiscountFields, NO_DISCOUNT } from '@/components/discount-fields';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import type { PatientHit } from '@/components/patients/patient-hit';
import { PatientPicker } from '@/components/patients/patient-picker';
import { ONE_PAYMENT, PaymentFields, paymentsInput } from '@/components/payment-fields';
import { Split } from '@/components/split';
import { SubmitButton } from '@/components/submit-button';
import { isTypingElsewhere } from '@/components/use-early-input';
import { useForm, useRequestId } from '@/components/use-form';
import { formatINR } from '@/domain/money';
import { saveLabBill } from './actions';
import {
  type Doctor,
  NO_REFERRER,
  ReferrerFields,
  referrerInput,
} from './referrer-fields';
import { type LabTest, TestPicker } from './test-picker';
import { useIpNo } from './use-ip-no';

type Props = { initialPatient: PatientHit | null; tests: LabTest[]; doctors: Doctor[] };

const PAY_CHOICES = [
  { value: 'account', label: 'Put on IPD account' },
  { value: 'now', label: 'Pay now' },
] as const;

export function LabBillForm({ initialPatient, tests, doctors }: Props) {
  const requestId = useRequestId();
  const [patient, setPatient] = useState(initialPatient);
  const [chosenIds, setChosenIds] = useState<number[]>([]);
  const [referrer, setReferrer] = useState(NO_REFERRER);
  const [discount, setDiscount] = useState(NO_DISCOUNT);
  const [payments, setPayments] = useState(ONE_PAYMENT);
  const [payWhen, setPayWhen] = useState<'account' | 'now'>('account');
  const admission = useIpNo(patient?.id);
  const onIpdAccount = admission.ipNo !== null && payWhen === 'account';

  // In the order they were ticked, as on the bill.
  const chosen = chosenIds.map((id) => tests.find((test) => test.id === id)!);
  const { bill, error: discountError } = previewBill(
    chosen.map(({ pricePaise }) => ({
      grossPaise: pricePaise,
      gstRateBp: 0,
      discountable: true,
    })),
    discount.amount
  );
  const form = useForm(saveLabBill, {
    getInput: () => ({
      requestId,
      patientId: patient?.id,
      testIds: chosenIds,
      ...referrerInput(referrer),
      onIpdAccount,
      discount: discount.amount,
      discountReason: discount.reason,
      payments: onIpdAccount ? [] : paymentsInput(payments, bill.totalPaise),
    }),
  });

  // The tests come next once the patient is known.
  const testBoxRef = useRef<HTMLInputElement>(null);
  const patientId = patient?.id;
  useEffect(() => {
    const box = testBoxRef.current;
    if (patientId !== undefined && !isTypingElsewhere(box)) box?.focus();
  }, [patientId]);

  function toggle(id: number) {
    setChosenIds((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]
    );
  }
  function changePatient(next: PatientHit | null) {
    setPatient(next);
    setPayWhen('account');
  }

  const total = formatINR(bill.totalPaise);
  const payment = (
    <>
      {chosen.length > 0 && <ChosenTests tests={chosen} onRemove={toggle} />}
      <BillSummary bill={bill} />
      {chosen.length > 0 && (
        <DiscountFields
          value={discount}
          onChange={setDiscount}
          error={discountError ?? form.errors.discount}
          reasonError={form.errors.discountReason}
        />
      )}
      {admission.error && (
        <p role="alert" className="text-small text-danger">
          Could not check whether this patient is admitted. {admission.error}
        </p>
      )}
      {admission.ipNo !== null && (
        <div className="space-y-3">
          <p>This patient is admitted, {admission.ipNo}.</p>
          <ChoiceCards
            legend="Payment"
            choices={PAY_CHOICES}
            value={payWhen}
            onChange={setPayWhen}
          />
        </div>
      )}
      {bill.totalPaise > 0 && !onIpdAccount && !admission.isChecking && (
        <PaymentFields
          duePaise={bill.totalPaise}
          value={payments}
          onChange={setPayments}
          errors={form.errors}
        />
      )}
      <FormError state={form.state} />
      <SubmitButton
        sticky
        isPending={form.isPending || admission.isChecking}
        pendingLabel={admission.isChecking ? 'One moment…' : 'Saving…'}
      >
        {bill.totalPaise === 0
          ? 'Make bill'
          : onIpdAccount
            ? `Put ${total} on IPD account`
            : `Make bill for ${total}`}
      </SubmitButton>
    </>
  );

  return (
    <form onSubmit={form.onSubmit}>
      <Split mode="stack" pane={payment}>
        <Panel>
          <PatientPicker
            value={patient}
            onChange={changePatient}
            error={form.errors.patientId}
            autoFocus={!initialPatient}
          />
        </Panel>
        <Panel className="space-y-5">
          <TestPicker
            tests={tests}
            chosenIds={chosenIds}
            onToggle={toggle}
            error={chosenIds.length === 0 ? form.errors.testIds : undefined}
            boxRef={testBoxRef}
            autoFocus={initialPatient !== null}
          />
          <ReferrerFields
            doctors={doctors}
            value={referrer}
            onChange={setReferrer}
            error={form.errors.prescriberName}
          />
        </Panel>
      </Split>
    </form>
  );
}

function ChosenTests({
  tests,
  onRemove,
}: {
  tests: LabTest[];
  onRemove: (id: number) => void;
}) {
  return (
    <ul aria-label="Chosen tests" className="divide-y divide-line border-b border-line">
      {tests.map(({ id, name, pricePaise }) => (
        <li key={id} className="flex items-center gap-3">
          <span className="min-w-0 flex-1 py-2 wrap-break-word">{name}</span>
          <span className="tabular-nums">{formatINR(pricePaise)}</span>
          <TextButton aria-label={`Remove ${name}`} onClick={() => onRemove(id)}>
            Remove
          </TextButton>
        </li>
      ))}
    </ul>
  );
}
