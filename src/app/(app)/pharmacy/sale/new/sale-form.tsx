'use client';

import { useRef, useState } from 'react';
import { BillSummary, previewBill } from '@/components/bill-summary';
import { DiscountFields, NO_DISCOUNT } from '@/components/discount-fields';
import { FormError } from '@/components/form-error';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import type { PatientHit } from '@/components/patients/patient-hit';
import { PatientPicker } from '@/components/patients/patient-picker';
import { ONE_PAYMENT, PaymentFields, paymentsInput } from '@/components/payment-fields';
import { Split } from '@/components/split';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { sendAction, useForm, useRequestId } from '@/components/use-form';
import { formatINR } from '@/domain/money';
import { splitAcrossBatches } from '@/domain/stock';
import { typedQuantity } from '../../quantity';
import { findAdmission, makeSale } from './actions';
import { type SaleLine, SaleLines } from './sale-lines';
import {
  type Doctor,
  NO_PRESCRIBER,
  PrescriberFields,
  prescriberInput,
} from './prescriber-fields';

type Admission = { id: number; ipNo: string; room: string | null };
type Props = {
  initialPatient: PatientHit | null;
  initialAdmission: Admission | null;
  doctors: Doctor[];
  taxRules: { taxed: boolean; taxedOnIpdAccount: boolean };
};

export function SaleForm({ initialPatient, initialAdmission, doctors, taxRules }: Props) {
  const requestId = useRequestId();
  const [patient, setPatient] = useState(initialPatient);
  const [admission, setAdmission] = useState(initialAdmission);
  const [isChecking, setIsChecking] = useState(false);
  const [admissionError, setAdmissionError] = useState<string>();
  const [wantsAccount, setWantsAccount] = useState(true);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [prescriber, setPrescriber] = useState(NO_PRESCRIBER);
  const [discount, setDiscount] = useState(NO_DISCOUNT);
  const [payments, setPayments] = useState(ONE_PAYMENT);
  const [hasChanged, setHasChanged] = useState(false);
  const patientIdRef = useRef(initialPatient?.id);
  const isOnAccount = admission !== null && wantsAccount;

  // The same split and sums as on the server, so the total is the one on the bill.
  const parts = lines.flatMap(({ medicine, qty }) =>
    splitAcrossBatches(medicine.batches, typedQuantity(qty)).map(({ grossPaise }) => ({
      grossPaise,
      gstRateBp: medicine.gstRateBp,
      discountable: true,
    }))
  );
  const taxed = isOnAccount ? taxRules.taxedOnIpdAccount : taxRules.taxed;
  const { bill, error: discountError } = previewBill(parts, discount.amount, taxed);

  const paid = isOnAccount || isChecking ? [] : paymentsInput(payments, bill.totalPaise);
  const form = useForm(makeSale, {
    getInput: () => ({
      requestId,
      patientId: patient?.id as number,
      ...prescriberInput(prescriber),
      onIpdAccount: isOnAccount,
      lines: lines.map(({ medicine, qty }) => ({ medicineId: medicine.id, qty })),
      discount: discount.amount,
      discountReason: discount.reason,
      payments: paid,
      expectedTotalPaise: bill.totalPaise,
    }),
    // Without a bill: the stock is not what this screen showed.
    onDone: (data) => {
      const fresh = new Map(data?.changed.map((medicine) => [medicine.id, medicine]));
      setLines((old) =>
        old.map((line) => ({
          ...line,
          medicine: fresh.get(line.medicine.id) ?? line.medicine,
        }))
      );
      setHasChanged(true);
    },
  });

  async function changePatient(next: PatientHit | null) {
    patientIdRef.current = next?.id;
    setPatient(next);
    setAdmission(null);
    setAdmissionError(undefined);
    setWantsAccount(true);
    setIsChecking(next !== null);
    if (!next) return;
    const found = await sendAction(findAdmission, { patientId: next.id });
    if (patientIdRef.current !== next.id) return;
    setIsChecking(false);
    setAdmission(found.data ?? null);
    if (!found.ok) setAdmissionError(found.message);
  }

  const total = formatINR(bill.totalPaise);
  const payment = (
    <>
      <BillSummary bill={bill} />
      {lines.length > 0 && (
        <DiscountFields
          value={discount}
          onChange={setDiscount}
          error={discountError ?? form.errors.discount}
          reasonError={form.errors.discountReason}
        />
      )}
      {admissionError && (
        <p role="alert" className="text-small text-danger">
          Could not check whether this patient is admitted. {admissionError}
        </p>
      )}
      {admission && (
        <TickBox
          label="Put on IPD account"
          hint={[`Admitted, ${admission.ipNo}`, admission.room, 'Paid at discharge']
            .filter(Boolean)
            .join('. ')}
          checked={isOnAccount}
          onChange={(event) => setWantsAccount(event.target.checked)}
        />
      )}
      {bill.totalPaise > 0 && !isOnAccount && !isChecking && (
        <PaymentFields
          duePaise={bill.totalPaise}
          value={payments}
          onChange={setPayments}
          errors={form.errors}
        />
      )}
      {hasChanged && (
        <Notice>
          The stock has just changed, and with it the price. Nothing is saved yet. Check
          the new total and make the bill again.
        </Notice>
      )}
      <FormError state={form.state} />
      <SubmitButton
        sticky
        isPending={form.isPending || isChecking}
        pendingLabel={isChecking ? 'One moment…' : 'Saving…'}
        payments={paid}
      >
        {bill.totalPaise === 0
          ? 'Make bill'
          : isOnAccount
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
            autoFocus
          />
        </Panel>
        <Panel className="space-y-5">
          <SaleLines
            autoFocus={initialPatient !== null}
            lines={lines}
            onChange={setLines}
            errors={form.errors}
          />
          <PrescriberFields
            doctors={doctors}
            value={prescriber}
            onChange={setPrescriber}
            h1Names={lines
              .filter(({ medicine }) => medicine.scheduleH1)
              .map(({ medicine }) => medicine.name)}
            error={form.errors.prescriberName}
          />
        </Panel>
      </Split>
    </form>
  );
}
