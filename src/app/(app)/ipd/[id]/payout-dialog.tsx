'use client';

import { useRef, useState } from 'react';
import { AmountLine } from '@/components/amount-line';
import { Button, TextButton } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FieldError, SelectField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { MoneyInput } from '@/components/money-input';
import { typedPaise } from '@/components/money-text';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { type PayoutTotal, tooMuchText } from '../payout-rows';
import { savePayout } from './actions';

/** A row as typed. */
export type PayoutDraft = { headId: string; doctorId: string; amount: string };
type Row = PayoutDraft & { key: string };

type Props = {
  admissionId: number;
  /** The saved rows, or none for a new split. */
  saved: PayoutDraft[];
  heads: { id: number; name: string; picksDoctor: boolean }[];
  doctors: { id: number; name: string }[];
  total: PayoutTotal;
  clinicName: string;
  /** Also after it is saved. */
  canChange: boolean;
};

export function PayoutDialog(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  const isNew = props.saved.length === 0;
  return (
    <>
      {isNew ? (
        <Button onClick={() => setIsOpen(true)}>Add payout split</Button>
      ) : (
        <TextButton onClick={() => setIsOpen(true)}>Change</TextButton>
      )}
      {isOpen && (
        <Dialog title={isNew ? 'Payout split' : 'Change payout split'} onClose={close}>
          <PayoutForm {...props} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

const emptyRow = (): Row => ({
  key: crypto.randomUUID(),
  headId: '',
  doctorId: '',
  amount: '',
});

function PayoutForm({
  admissionId,
  saved,
  heads,
  doctors,
  total,
  clinicName,
  canChange,
  onClose,
}: Props & { onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() =>
    saved.length === 0
      ? [emptyRow()]
      : saved.map((row) => ({ ...row, key: crypto.randomUUID() }))
  );
  // As they were sent, which is what the errors are about.
  const [sentRows, setSentRows] = useState(rows);
  // Those there from the start leave the focus alone.
  const [addedKey, setAddedKey] = useState('');
  const addButton = useRef<HTMLButtonElement>(null);

  const picksDoctor = ({ headId }: Row) =>
    heads.some(({ id, picksDoctor }) => picksDoctor && String(id) === headId);
  const form = useForm(savePayout, {
    getInput: () => {
      setSentRows(rows);
      return {
        admissionId,
        rows: rows.map((row) => ({
          headId: row.headId,
          // The one chosen under another head stays in the row, for a slip of the finger.
          doctorId: (picksDoctor(row) && row.doctorId) || undefined,
          amount: row.amount,
        })),
      };
    },
    onDone: onClose,
  });

  function add() {
    const row = emptyRow();
    setAddedKey(row.key);
    setRows([...rows, row]);
  }

  const rowsPaise = rows.reduce((sum, { amount }) => sum + typedPaise(amount), 0);
  const clinicPaise = total.paise - rowsPaise;
  return (
    // Not on paper either, when the page is printed with this window open.
    <form onSubmit={form.onSubmit} className="space-y-5 print:hidden">
      <div>
        {rows.map((row, i) => {
          const asksDoctor = picksDoctor(row);
          const sentAt = sentRows.findIndex(({ key }) => key === row.key);
          const cell = (name: keyof PayoutDraft) => ({
            value: row[name],
            error: form.errors[`rows.${sentAt}.${name}`],
          });
          const change = (part: Partial<PayoutDraft>) =>
            setRows(rows.map((old) => (old === row ? { ...old, ...part } : old)));
          return (
            <div
              key={row.key}
              role="group"
              aria-label={`Row ${i + 1}`}
              className="grid grid-cols-1 items-start gap-3 border-b border-line py-4 first:pt-0 sm:grid-cols-2"
            >
              <div className="col-start-1 row-start-1">
                <SelectField
                  label="Head"
                  autoFocus={row.key === addedKey}
                  {...cell('headId')}
                  onChange={({ target }) => change({ headId: target.value })}
                >
                  <option value="" disabled>
                    Choose
                  </option>
                  {heads.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </SelectField>
              </div>
              {asksDoctor && (
                <div className="sm:col-start-2 sm:row-start-1">
                  <SelectField
                    label="Doctor"
                    {...cell('doctorId')}
                    onChange={({ target }) => change({ doctorId: target.value })}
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
              <div className={asksDoctor ? '' : 'sm:col-start-2 sm:row-start-1'}>
                <MoneyInput
                  label="Amount"
                  {...cell('amount')}
                  onChange={(amount) => change({ amount })}
                />
              </div>
              {rows.length > 1 && (
                // In the line of the first label, but after the boxes with the Tab key.
                <TextButton
                  className="col-span-full row-start-1 -mt-3 self-start justify-self-end"
                  aria-label={`Remove row ${i + 1}`}
                  onClick={() => {
                    setRows(rows.filter((old) => old !== row));
                    // The button that had the focus goes with the row.
                    addButton.current!.focus();
                  }}
                >
                  Remove
                </TextButton>
              )}
            </div>
          );
        })}
        <Button ref={addButton} icon="add" className="mt-4" onClick={add}>
          Add a row
        </Button>
        <FieldError>{form.errors.rows}</FieldError>
      </div>
      <div className="space-y-1">
        <AmountLine
          label={total.isFinal ? 'Final bill' : 'Total so far'}
          paise={total.paise}
        />
        <AmountLine label="Rows" paise={rowsPaise} />
        {clinicPaise < 0 ? (
          <p className="text-danger">{tooMuchText(-clinicPaise, total.isFinal)}</p>
        ) : (
          <AmountLine label={clinicName} paise={clinicPaise} isResult />
        )}
      </div>
      {!canChange && (
        <p className="text-quiet">After saving, only the owner can change it.</p>
      )}
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Save payout split</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
