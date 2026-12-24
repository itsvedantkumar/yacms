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
  const [isOnAccount, setIsOnAccount] = useState(false);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [prescriber, setPrescriber] = useState(NO_PRESCRIBER);
  const [discount, setDiscount] = useState(NO_DISCOUNT);
  const [payments, setPayments] = useState(ONE_PAYMENT);
  const [hasChanged, setHasChanged] = useState(false);
  const patientIdRef = useRef(initialPatient?.id);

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

  const form = useForm(makeSale, {
    getInput: () => ({
      requestId,
      patientId: patient?.id as number,
      ...prescriberInput(prescriber),
      onIpdAccount: isOnAccount,
      lines: lines.map(({ medicine, qty }) => ({ medicineId: medicine.id, qty })),
      discount: discount.amount,
      discountReason: discount.reason,
      payments: isOnAccount ? [] : paymentsInput(payments, bill.totalPaise),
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
    setIsOnAccount(false);
    if (!next) return;
    const { data } = await sendAction(findAdmission, { patientId: next.id });
    if (patientIdRef.current === next.id) setAdmission(data ?? null);
  }

  return (
    <form
      onSubmit={form.onSubmit}
      className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_320px] md:gap-5 lg:grid-cols-[minmax(0,1fr)_360px]"
    >
      <div className="grid min-w-0 gap-4 md:gap-5">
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
            // Once the patient is known, the medicines are next.
            focusKey={patient?.id}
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
      </div>
      <Panel className="space-y-5">
        <BillSummary bill={bill} />
        <DiscountFields
          value={discount}
          onChange={setDiscount}
          error={discountError ?? form.errors.discount}
          reasonError={form.errors.discountReason}
        />
        {admission && (
          <TickBox
            label="Put on IPD account"
            hint={[`Admitted, ${admission.ipNo}`, admission.room, 'Paid at discharge']
              .filter(Boolean)
              .join('. ')}
            checked={isOnAccount}
            onChange={(event) => setIsOnAccount(event.target.checked)}
          />
        )}
        {!isOnAccount && (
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
        <SubmitButton isPending={form.isPending} sticky>
          {bill.totalPaise > 0
            ? `Make bill for ${formatINR(bill.totalPaise)}`
            : 'Make bill'}
        </SubmitButton>
      </Panel>
    </form>
  );
}
