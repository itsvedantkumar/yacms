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
import { SubmitButton } from '@/components/submit-button';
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
    if (patientId !== undefined) testBoxRef.current?.focus();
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
  return (
    <form
      onSubmit={form.onSubmit}
      className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_320px] md:gap-5 lg:grid-cols-[minmax(0,1fr)_360px]"
    >
      <Panel className="space-y-6">
        <PatientPicker
          value={patient}
          onChange={changePatient}
          error={form.errors.patientId}
          autoFocus={!initialPatient}
        />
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
      <Panel title="This bill" className="space-y-5">
        <ChosenTests tests={chosen} onRemove={toggle} />
        {chosen.length > 0 && (
          <>
            <BillSummary bill={bill} />
            <DiscountFields
              value={discount}
              onChange={setDiscount}
              error={discountError ?? form.errors.discount}
              reasonError={form.errors.discountReason}
            />
          </>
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
        {chosen.length > 0 && !onIpdAccount && (
          <PaymentFields
            duePaise={bill.totalPaise}
            value={payments}
            onChange={setPayments}
            errors={form.errors}
          />
        )}
        <FormError state={form.state} />
        <SubmitButton isPending={form.isPending} sticky>
          {chosen.length === 0
            ? 'Save lab bill'
            : onIpdAccount
              ? `Put ${total} on IPD account`
              : `Save lab bill, ${total}`}
        </SubmitButton>
      </Panel>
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
  if (tests.length === 0) return <p className="text-quiet">No tests chosen yet.</p>;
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
