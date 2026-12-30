'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { formatExpiry } from '@/domain/stock';
import type { MedicineBatch } from '@/services/stock';
import { MonthField } from '../../stock-in/month-field';
import { saveMfgDate } from '../actions';
import { inRowClass } from './in-row-class';

type Props = { batch: MedicineBatch };

/** The date itself, to press when it is wrong, or "Add date" while there is none. */
export function MfgDateButton({ batch }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  const { batchNo, mfgDate } = batch;
  const words = mfgDate ? formatExpiry(mfgDate) : 'Add date';
  return (
    <>
      <Button
        variant="quiet"
        size="little"
        className={`${inRowClass} tabular-nums`}
        aria-label={`${words}, manufacturing date of batch ${batchNo}`}
        onClick={() => setIsOpen(true)}
      >
        {words}
      </Button>
      {isOpen && (
        <Dialog title={`Manufacturing date of batch ${batchNo}`} onClose={close}>
          <MfgDateForm batch={batch} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

function MfgDateForm({ batch, onClose }: Props & { onClose: () => void }) {
  const [mfgDate, setMfgDate] = useState(
    batch.mfgDate ? formatExpiry(batch.mfgDate) : ''
  );
  const form = useForm(saveMfgDate, {
    getInput: () => ({ batchId: batch.id, mfgDate }),
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <MonthField
        label="Mfg. date"
        value={mfgDate}
        onChange={setMfgDate}
        error={form.errors.mfgDate}
        hint={`As printed on the pack. This batch expires ${formatExpiry(batch.expiry)}.`}
      />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Save</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
