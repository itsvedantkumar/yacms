'use client';

import { useState } from 'react';
import { BillSummary, previewBill } from '@/components/bill-summary';
import { DiscountFields, NO_DISCOUNT } from '@/components/discount-fields';
import { SelectField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import type { PatientHit } from '@/components/patients/patient-hit';
import { PatientPicker } from '@/components/patients/patient-picker';
import { ONE_PAYMENT, PaymentFields, paymentsInput } from '@/components/payment-fields';
import { Split } from '@/components/split';
import { SubmitButton } from '@/components/submit-button';
import { useForm, useRequestId } from '@/components/use-form';
import type { Service } from '@/services/catalog';
import { makeServicesBill } from '../../actions';
import { itemLines, NO_ITEMS, NO_LINES_ERROR, toBillLines } from '../../items';
import { ItemsFields } from '../../items-fields';

type Props = {
  services: Service[];
  doctors: { id: number; name: string }[];
  initialPatient: PatientHit | null;
};

export function ServicesBillForm({ services, doctors, initialPatient }: Props) {
  const requestId = useRequestId();
  const [patient, setPatient] = useState(initialPatient);
  const [items, setItems] = useState(NO_ITEMS);
  const [doctorId, setDoctorId] = useState(doctors.length === 1 ? doctors[0]!.id : null);
  const [discount, setDiscount] = useState(NO_DISCOUNT);
  const [payments, setPayments] = useState(ONE_PAYMENT);

  const lines = itemLines(items, services, doctorId ?? undefined);
  const needsDoctor = services.some(
    ({ id, isDoctorFee }) => isDoctorFee && items.quantities[id] !== undefined
  );
  const { bill, error } = previewBill(
    toBillLines(lines.map((line) => line.paise)),
    discount.amount
  );
  const form = useForm(makeServicesBill, {
    getInput: () => ({
      requestId,
      patientId: patient?.id,
      lines: lines.map((line) => line.input),
      discount: discount.amount,
      discountReason: discount.reason,
      payments: paymentsInput(payments, bill.totalPaise),
    }),
  });
  // About the items as a whole: there are none, or the doctor is missing.
  const { lines: linesError, ...errors } = form.errors;
  // "Please check the marked fields" goes when what was missing is there.
  const isFixed =
    (errors.patientId && patient) || (linesError === NO_LINES_ERROR && lines.length > 0);

  return (
    <form onSubmit={form.onSubmit}>
      <Split
        mode="stack"
        pane={
          <>
            <BillSummary bill={bill} />
            <DiscountFields
              value={discount}
              onChange={setDiscount}
              error={error ?? errors.discount}
              reasonError={errors.discountReason}
            />
            {bill.totalPaise > 0 && (
              <PaymentFields
                duePaise={bill.totalPaise}
                value={payments}
                onChange={setPayments}
                errors={errors}
              />
            )}
            {!isFixed && <FormError state={form.state} />}
            <SubmitButton isPending={form.isPending} sticky>
              Make bill
            </SubmitButton>
          </>
        }
      >
        <p className="text-quiet">
          For services only, such as a dressing or an injection. To see a doctor, make a
          new OPD visit.
        </p>
        <Panel>
          <PatientPicker
            value={patient}
            onChange={setPatient}
            error={errors.patientId}
            autoFocus
          />
        </Panel>
        <Panel className="space-y-5">
          <ItemsFields
            services={services}
            value={items}
            onChange={setItems}
            errors={lines.length === 0 ? form.errors : errors}
          />
          {needsDoctor && (
            <SelectField
              label="Doctor for this service"
              value={doctorId ?? ''}
              onChange={(event) => setDoctorId(Number(event.target.value))}
              error={doctorId === null ? linesError : undefined}
            >
              <option value="" disabled>
                Choose
              </option>
              {doctors.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
          )}
        </Panel>
      </Split>
    </form>
  );
}
