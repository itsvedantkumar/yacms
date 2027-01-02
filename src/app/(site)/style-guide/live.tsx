'use client';

import { type FormEvent, useId, useState } from 'react';
import type { ActionState } from '@/auth/action';
import { BillSummary, previewBill } from '@/components/bill-summary';
import { Button } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Dialog, DialogButtons } from '@/components/dialog';
import { DiscountFields, NO_DISCOUNT } from '@/components/discount-fields';
import { Field, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Icon } from '@/components/icon';
import { inputClass } from '@/components/input-class';
import { MoneyInput } from '@/components/money-input';
import { PatientLines } from '@/components/patients/patient-hit';
import { ONE_PAYMENT, PaymentFields } from '@/components/payment-fields';
import { CollectButton } from '@/components/payments/collect-dialog';
import { SearchResults } from '@/components/search-box';
import { SegmentChoice } from '@/components/segments';
import { ToastProvider, useToast } from '@/components/toast';
import { OUTDATED_PAGE } from '@/domain/outdated-page';
import type { Service } from '@/services/catalog';
import { ASHA, BILL, PATIENTS } from './samples';
import { State, States } from './specimen';

/* The parts that need the browser. Nothing in here is ever sent or saved. */

const nothing = () => {};

export function MoneyStates() {
  const [typed, setTyped] = useState('1,250.50');
  return (
    <States>
      <State label="Try it">
        <MoneyInput label="Amount received" value={typed} onChange={setTyped} />
      </State>
      <State label="Zero">
        <MoneyInput label="Follow-up fee" value="0" onChange={nothing} />
      </State>
      <State label="Wrong">
        <MoneyInput
          label="Amount received"
          value="50 rs"
          onChange={nothing}
          error="Enter an amount like 500 or 1,250.50."
        />
      </State>
    </States>
  );
}

const DOCTORS = [
  { value: 'one', label: 'Dr Demo One', end: '6 of 20' },
  { value: 'two', label: 'Dr Demo Two', end: '11 of 15' },
  { value: 'four', label: 'Dr Demo Four', end: 'Full, 15 of 15', disabled: true },
] as const;

export function DoctorChoice() {
  const [doctor, setDoctor] = useState<(typeof DOCTORS)[number]['value']>('one');
  return (
    <ChoiceCards
      legend="Doctor"
      choices={DOCTORS}
      value={doctor}
      onChange={setDoctor}
      selectOnPhone
    />
  );
}

/** A still picture: the real box asks the server, which only answers people signed in. */
export function SearchStates() {
  const listId = useId();
  const box = (typed?: string, error?: string, status?: string) => (
    <Field label="Patient" error={error} status={status}>
      {(props) => (
        <span className="relative block">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-quiet">
            <Icon name="search" />
          </span>
          <input
            {...props}
            readOnly
            value={typed}
            placeholder="Name, phone or patient ID"
            className={`${inputClass} pl-10`}
          />
        </span>
      )}
    </Field>
  );
  return (
    <States columns={2}>
      <State label="Typing: the list opens">
        {box('ash')}
        <div className="mt-1">
          <SearchResults
            id={listId}
            label="Patient"
            items={PATIENTS}
            marked={0}
            itemKey={({ id }) => id}
            renderItem={(patient) => <PatientLines patient={patient} />}
            onPick={nothing}
          />
        </div>
      </State>
      <div className="grid gap-px">
        <State label="Empty">{box()}</State>
        <State label="Nothing found">{box('zz', undefined, 'No patient found.')}</State>
        <State label="Wrong">{box(undefined, 'Choose the patient.')}</State>
      </div>
    </States>
  );
}

const SERVICE = {
  dept: 'opd',
  gstRateBp: 0,
  sac: null,
  isDoctorFee: false,
  isActive: true,
} as const;
const SERVICES: Service[] = [
  { ...SERVICE, id: 1, name: 'Dressing', pricePaise: 50_000 },
  { ...SERVICE, id: 2, name: 'Injection', pricePaise: 10_000 },
];

export function CollectDemo() {
  return (
    <ToastProvider>
      <CollectStates />
    </ToastProvider>
  );
}

/** The real window. What it would send is caught before its own form hears of it. */
function CollectStates() {
  const say = useToast();
  // A new button is one whose window is closed.
  const [round, setRound] = useState(0);
  function catchForm(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    setRound(round + 1);
    say('Nothing is saved in the style guide.');
  }
  const collect = { name: ASHA.name, what: { billId: 0, duePaise: 30_000 } };
  return (
    <div onSubmitCapture={catchForm}>
      <States columns={2}>
        <State label="On a bill or in a pane">
          <CollectButton key={round} {...collect} />
        </State>
        <State label="In a row, beside the amount">
          <CollectButton key={round} {...collect} size="little" variant="soft" />
        </State>
        <State label="More items on a bill">
          <CollectButton
            key={round}
            name={ASHA.name}
            variant="secondary"
            what={{ bill: BILL.bill, doctorId: 1, services: SERVICES }}
          />
        </State>
      </States>
    </div>
  );
}

export function ToastButton() {
  return (
    <ToastProvider>
      <SayButton />
    </ToastProvider>
  );
}

function SayButton() {
  const say = useToast();
  return (
    <Button
      onClick={() =>
        say(`₹300 collected from ${ASHA.name}, Cash.`, {
          href: '#messages',
          label: 'Print bill',
        })
      }
    >
      Show the message
    </Button>
  );
}

type Queue = 'all' | 'one' | 'two';
const QUEUES: { value: Queue; label: string; longLabel: string; count: number }[] = [
  { value: 'all', label: 'All', longLabel: 'All doctors', count: 41 },
  { value: 'one', label: 'Dr One', longLabel: 'Dr Demo One', count: 24 },
  { value: 'two', label: 'Dr Two', longLabel: 'Dr Demo Two', count: 17 },
];

export function QueueChoice() {
  const [queue, setQueue] = useState<Queue>('all');
  return (
    <SegmentChoice legend="Doctor" choices={QUEUES} value={queue} onChange={setQueue} />
  );
}

const FEE = [{ grossPaise: 60_000, gstRateBp: 0, discountable: true }];

export function PaymentDemo() {
  const [discount, setDiscount] = useState({
    ...NO_DISCOUNT,
    amount: '50',
    reason: 'Senior citizen',
  });
  const [payments, setPayments] = useState(ONE_PAYMENT);
  const { bill, error } = previewBill(FEE, discount.amount);
  return (
    <States columns={2}>
      <State label="What it costs, and a discount">
        <div className="space-y-5">
          <BillSummary bill={bill} label="Fee to collect" />
          <DiscountFields value={discount} onChange={setDiscount} error={error} />
        </div>
      </State>
      <State label="How it is paid">
        <PaymentFields
          duePaise={bill.totalPaise}
          value={payments}
          onChange={setPayments}
          errors={{}}
        />
      </State>
    </States>
  );
}

export function FormErrorStates() {
  return (
    <States columns={2}>
      <State label="Not saved">
        <FormError
          state={{
            ok: false,
            message: 'Only 4 strips of Cetirizine 10 are left. Sell fewer, or add stock.',
          }}
        />
      </State>
      <State label="The app was updated meanwhile">
        <FormError state={OUTDATED_PAGE} />
      </State>
    </States>
  );
}

export function DialogButton() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Open a dialog</Button>
      {isOpen && (
        <Dialog title="Change phone number" onClose={() => setIsOpen(false)}>
          <div className="space-y-5">
            <TextField label="Phone number" inputMode="tel" defaultValue="9000000028" />
            <DialogButtons>
              <Button variant="primary" onClick={() => setIsOpen(false)}>
                Save number
              </Button>
              <Button onClick={() => setIsOpen(false)}>Go back</Button>
            </DialogButtons>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Answers like the server would, without one. */
async function cancelNothing(
  _previous: ActionState,
  { reason }: { reason: string }
): Promise<ActionState> {
  return reason.trim()
    ? { ok: true }
    : { ok: false, fieldErrors: { reason: 'Write the reason.' } };
}

export function ConfirmButton() {
  return (
    <ConfirmDialog
      trigger="Cancel this bill"
      title="Cancel bill OPD/26-27/000214?"
      confirmLabel="Cancel the bill"
      action={cancelNothing}
      input={{}}
      withReason
    >
      <p>The patient gets ₹450 back. A cancelled bill stays in the list, crossed out.</p>
    </ConfirmDialog>
  );
}
