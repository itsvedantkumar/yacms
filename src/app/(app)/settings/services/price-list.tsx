'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { SelectField, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { MoneyInput } from '@/components/money-input';
import { moneyText } from '@/components/money-text';
import { Panel } from '@/components/panel';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import { formatINR } from '@/domain/money';
import type { Service, ServiceDept } from '@/services/catalog';
import { ActionButton } from '../action-button';
import { addService, changeService, changeServiceActive } from './actions';

const EXAMPLES: Record<ServiceDept, string> = {
  opd: 'Such as dressing, injection or ECG.',
  ipd: 'Such as room, nursing or doctor visit.',
  lab: 'Such as complete blood count.',
};

const LIST = 'divide-y divide-line-soft border-y border-line';

type Props = {
  dept: ServiceDept;
  services: Service[];
  /** Whether bills show GST, so that a rate is needed. */
  hasGst: boolean;
};

export function PriceList({ dept, services, hasGst }: Props) {
  const [openId, setOpenId] = useState<number | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const current = services.filter(({ isActive }) => isActive);
  const takenOff = services.filter(({ isActive }) => !isActive);
  return (
    <div className="space-y-5">
      <AddService
        // A fresh form for the next one, ready while the list is still loading.
        key={added.length}
        dept={dept}
        hasGst={hasGst}
        lastAdded={added.at(-1)}
        onAdded={(name) => setAdded([...added, name])}
      />
      {current.length === 0 ? (
        <EmptyState title="Nothing on this list yet">{EXAMPLES[dept]}</EmptyState>
      ) : (
        <div className="space-y-3">
          <p className="text-small text-quiet">
            The price is what the patient pays. A new price counts from the next bill.
          </p>
          <ul className={LIST}>
            {current.map((service) => (
              <li key={service.id} className="py-1">
                {openId === service.id ? (
                  <EditService
                    service={service}
                    hasGst={hasGst}
                    onClose={() => setOpenId(null)}
                  />
                ) : (
                  <ServiceLine
                    service={service}
                    hasGst={hasGst}
                    onEdit={() => setOpenId(service.id)}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {takenOff.length > 0 && (
        <section className="space-y-3">
          <h2>Taken off the list</h2>
          <ul className={LIST}>
            {takenOff.map(({ id, name }) => (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
              >
                <span className="min-w-0 wrap-break-word">{name}</span>
                <ActionButton
                  action={changeServiceActive}
                  input={{ serviceId: id, isActive: true }}
                >
                  Put back
                </ActionButton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ServiceLine({
  service: { name, pricePaise, isDoctorFee, gstRateBp },
  hasGst,
  onEdit,
}: {
  service: Service;
  hasGst: boolean;
  onEdit: () => void;
}) {
  const notes = [isDoctorFee && "Doctor's fee", hasGst && `GST ${gstRateBp / 100}%`];
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1 wrap-break-word">
        {name}
        <span className="block text-small text-quiet empty:hidden">
          {notes.filter(Boolean).join(', ')}
        </span>
      </div>
      <span className="tabular-nums">{formatINR(pricePaise)}</span>
      <Button variant="quiet" onClick={onEdit} aria-label={`Change ${name}`}>
        Change
      </Button>
    </div>
  );
}

/** A whole list can be typed with Enter. */
function AddService({
  dept,
  hasGst,
  lastAdded,
  onAdded,
}: {
  dept: ServiceDept;
  hasGst: boolean;
  lastAdded?: string;
  onAdded: (name: string) => void;
}) {
  const [price, setPrice] = useState('');
  const form = useForm(addService, {
    getInput: (element) => serviceInput(element, price, { dept }),
    onDone: (data) => onAdded(data!.name),
  });
  return (
    <Panel title={dept === 'lab' ? 'Add a test' : 'Add to the list'}>
      <form onSubmit={form.onSubmit} className="space-y-4">
        <ServiceFields
          dept={dept}
          hasGst={hasGst}
          price={price}
          onPriceChange={setPrice}
          errors={form.errors}
        />
        <FormError state={form.state} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="w-full sm:w-40">
            <SubmitButton variant="secondary" isPending={form.isPending}>
              Add
            </SubmitButton>
          </div>
          <p role="status" className="min-w-0 wrap-break-word text-quiet">
            {lastAdded && `Added ${lastAdded}.`}
          </p>
        </div>
      </form>
    </Panel>
  );
}

function EditService({
  service,
  hasGst,
  onClose,
}: {
  service: Service;
  hasGst: boolean;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [price, setPrice] = useState(moneyText(service.pricePaise));
  // It is nearly always the price that changes: typing replaces it.
  useEffect(() => {
    formRef.current!.querySelector<HTMLInputElement>('[inputmode=decimal]')!.select();
  }, []);
  const form = useForm(changeService, {
    getInput: (element) => serviceInput(element, price, { serviceId: service.id }),
    onDone: onClose,
  });
  return (
    <form
      ref={formRef}
      onSubmit={form.onSubmit}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="space-y-4 py-3"
    >
      <ServiceFields
        dept={service.dept}
        service={service}
        hasGst={hasGst}
        price={price}
        onPriceChange={setPrice}
        errors={form.errors}
      />
      <FormError state={form.state} />
      <div className="grid gap-2 sm:grid-cols-3">
        <SubmitButton isPending={form.isPending}>Save</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
        <ActionButton
          action={changeServiceActive}
          input={{ serviceId: service.id, isActive: false }}
        >
          Take off the list
        </ActionButton>
      </div>
    </form>
  );
}

function serviceInput(
  element: HTMLFormElement,
  price: string,
  target: { dept: ServiceDept } | { serviceId: number }
): FormData {
  const input = new FormData(element);
  input.set('price', price);
  for (const [name, value] of Object.entries(target)) input.set(name, String(value));
  return input;
}

function ServiceFields({
  dept,
  service,
  hasGst,
  price,
  onPriceChange,
  errors,
}: {
  dept: ServiceDept;
  service?: Service;
  hasGst: boolean;
  price: string;
  onPriceChange: (price: string) => void;
  errors: Record<string, string>;
}) {
  return (
    <>
      <div className="grid items-start gap-3 sm:grid-cols-wide-narrow">
        <TextField
          label="Name"
          name="name"
          autoFocus={!service}
          autoCapitalize="sentences"
          maxLength={100}
          defaultValue={service?.name}
          error={errors.name}
        />
        <MoneyInput
          label="Price"
          value={price}
          onChange={onPriceChange}
          error={errors.price}
        />
        {hasGst && (
          <>
            <TextField
              label="SAC code"
              name="sac"
              optional
              inputMode="numeric"
              maxLength={10}
              defaultValue={service?.sac ?? ''}
              error={errors.sac}
            />
            <SelectField
              label="GST"
              name="gstRateBp"
              defaultValue={service?.gstRateBp ?? 0}
              error={errors.gstRateBp}
            >
              <option value={0}>No GST</option>
              <option value={500}>5%</option>
              <option value={1800}>18%</option>
            </SelectField>
          </>
        )}
      </div>
      {dept === 'ipd' && (
        <TickBox
          label="Doctor's fee: ask which doctor, and count the share"
          name="isDoctorFee"
          defaultChecked={service?.isDoctorFee}
        />
      )}
    </>
  );
}
