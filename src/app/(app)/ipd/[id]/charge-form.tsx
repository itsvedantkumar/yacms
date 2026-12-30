'use client';

import { useEffect, useRef, useState } from 'react';
import { SelectField, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { MoneyInput } from '@/components/money-input';
import { SubmitButton } from '@/components/submit-button';
import { isTypingElsewhere } from '@/components/use-early-input';
import { useForm } from '@/components/use-form';
import { formatINR } from '@/domain/money';
import { saveCharge } from './actions';

type Props = {
  admissionId: number;
  /** The doctor of the stay, suggested for a doctor's fee. */
  doctorId: number;
  services: { id: number; name: string; pricePaise: number; isDoctorFee: boolean }[];
  doctors: { id: number; name: string }[];
};

const OTHER = 'other';
/** On a line of its own, or all in one line where that fits. */
const LONG_FIELD = 'min-w-0 grow basis-full @lg:basis-40';
/** The service, when another long field comes after it. */
const FIRST_OF_TWO = 'min-w-0 grow basis-full @2xl:basis-40';
/** For a number, and for the button beside it. */
const SHORT_FIELD = 'min-w-0 grow basis-24 @lg:grow-0';

/** One charge after the other: service, quantity, Enter, and the box is ready again. */
export function ChargeForm({ admissionId, doctorId, services, doctors }: Props) {
  const usualDoctor = doctors.some(({ id }) => id === doctorId) ? String(doctorId) : '';
  const empty = {
    service: '',
    qty: '1',
    doctorId: usualDoctor,
    description: '',
    amount: '',
  };
  const [draft, setDraft] = useState(empty);
  const change = (part: Partial<typeof empty>) => setDraft({ ...draft, ...part });
  const serviceRef = useRef<HTMLSelectElement>(null);

  const service = services.find(({ id }) => String(id) === draft.service);
  const isOther = draft.service === OTHER;
  const form = useForm(saveCharge, {
    getInput: () =>
      isOther
        ? {
            kind: 'other' as const,
            admissionId,
            description: draft.description,
            amount: draft.amount,
          }
        : {
            kind: 'service' as const,
            admissionId,
            serviceId: draft.service,
            qty: draft.qty,
            doctorId: service?.isDoctorFee ? draft.doctorId || undefined : undefined,
          },
    onDone: () => {
      setDraft(empty);
      serviceRef.current?.focus();
    },
  });

  // Ready to type in, but the stay is read from its top: on a phone this box is far down.
  useEffect(() => {
    const box = serviceRef.current;
    if (box && !isTypingElsewhere(box)) box.focus({ preventScroll: true });
  }, []);

  const quantity = Number(draft.qty);
  const status = service
    ? quantity > 1 &&
      `${draft.qty} × ${formatINR(service.pricePaise)} = ${formatINR(quantity * service.pricePaise)}`
    : // While the next charge is on its way, the state is still that of the one before.
      !draft.service && !form.isPending && form.state.ok && form.state.message;
  return (
    <form onSubmit={form.onSubmit} className="@container space-y-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className={isOther || service?.isDoctorFee ? FIRST_OF_TWO : LONG_FIELD}>
          <SelectField
            ref={serviceRef}
            label="Service"
            value={draft.service}
            onChange={(event) => change({ service: event.target.value })}
            status={status || ''}
            error={form.errors.serviceId}
          >
            <option value="" disabled>
              Choose
            </option>
            {services.map(({ id, name, pricePaise }) => (
              <option key={id} value={id}>
                {name}, {formatINR(pricePaise)}
              </option>
            ))}
            <option value={OTHER}>Other item</option>
          </SelectField>
        </div>
        {service?.isDoctorFee && (
          <div className={LONG_FIELD}>
            <SelectField
              label="Doctor"
              value={draft.doctorId}
              onChange={(event) => change({ doctorId: event.target.value })}
              error={form.errors.doctorId}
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
          </div>
        )}
        {isOther ? (
          <>
            <div className={LONG_FIELD}>
              <TextField
                label="What it is for"
                maxLength={200}
                value={draft.description}
                onChange={(event) => change({ description: event.target.value })}
                error={form.errors.description}
              />
            </div>
            <div className="min-w-0 grow basis-32 @lg:grow-0">
              <MoneyInput
                label="Amount"
                value={draft.amount}
                onChange={(amount) => change({ amount })}
                error={form.errors.amount}
              />
            </div>
          </>
        ) : (
          <div className={SHORT_FIELD}>
            <TextField
              label="Quantity"
              inputMode="numeric"
              maxLength={4}
              className="tabular-nums"
              value={draft.qty}
              onChange={(event) => change({ qty: event.target.value })}
              // So that typing replaces the 1.
              onFocus={(event) => event.target.select()}
              error={form.errors.qty}
            />
          </div>
        )}
        {/* As far down as the label of the boxes next to it. */}
        <div className={`${SHORT_FIELD} pt-6`}>
          <SubmitButton isPending={form.isPending} pendingLabel="Adding…">
            Add
          </SubmitButton>
        </div>
      </div>
      <FormError state={form.state} />
    </form>
  );
}
