'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { Dialog, DialogButtons } from '@/components/dialog';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm, useRequestId } from '@/components/use-form';
import { countUnits } from '@/domain/stock';
import type { MedicineBatch } from '@/services/stock';
import { typedQuantity } from '../../quantity';
import { correctStock } from '../actions';

type Props = { batch: MedicineBatch; unit: string; isExpired: boolean };

const DIRECTIONS = [
  { value: 'out', label: 'Take out' },
  { value: 'in', label: 'Put in' },
] as const;

/** For damage, a wrong count, or an expired batch, which is all taken out. */
export function CorrectStockButton(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  const { batch, isExpired } = props;
  const words = isExpired && batch.qtyOnHand > 0 ? 'Take out' : 'Correct stock';
  return (
    <>
      <Button
        variant="quiet"
        // As high as a finger needs, without making the row higher; the words are in line.
        className="-mx-3 -my-1.5 phone:-my-2.5"
        aria-label={`${words} of batch ${batch.batchNo}`}
        onClick={() => setIsOpen(true)}
      >
        {words}
      </Button>
      {isOpen && (
        <Dialog title={`Correct stock of batch ${batch.batchNo}`} onClose={close}>
          <CorrectStockForm {...props} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

function CorrectStockForm({
  batch,
  unit,
  isExpired,
  onClose,
}: Props & { onClose: () => void }) {
  const isWriteOff = isExpired && batch.qtyOnHand > 0;
  const [direction, setDirection] = useState<'out' | 'in'>('out');
  const [qty, setQty] = useState(isWriteOff ? String(batch.qtyOnHand) : '');
  const [reason, setReason] = useState(isWriteOff ? 'Expired' : '');
  const requestId = useRequestId();
  const form = useForm(correctStock, {
    getInput: () => ({ requestId, batchId: batch.id, direction, qty, reason }),
    onDone: onClose,
  });
  const change = typedQuantity(qty);
  const left = batch.qtyOnHand + (direction === 'in' ? change : -change);
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <p>{countUnits(batch.qtyOnHand, unit)} in stock now.</p>
      <ChoiceCards
        legend="Take out or put in"
        choices={DIRECTIONS}
        columns={2}
        value={direction}
        onChange={setDirection}
      />
      <TextField
        label="How many"
        inputMode="numeric"
        maxLength={7}
        value={qty}
        onChange={(event) => setQty(event.target.value)}
        error={form.errors.qty}
        hint={change > 0 && left >= 0 ? `Leaves ${countUnits(left, unit)}.` : undefined}
      />
      <TextField
        label="Reason"
        placeholder="Damaged, counted again"
        maxLength={300}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={form.errors.reason}
      />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Save</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
