'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm, useRequestId } from '@/components/use-form';
import { BatchFields } from '../stock-in/batch-fields';
import { focusNextOnEnter } from '../stock-in/focus-next';
import { SupplierField } from '../stock-in/supplier-field';
import { batchSum, usualPackSize } from '../stock-in/typed-batch';
import { addNewMedicine } from './actions';
import { MedicineFields } from './medicine-fields';
import { typedMedicine } from './typed-medicine';

type Props = { suppliers: string[] };

/** Adds a medicine with its first stock, and opens its page. */
export function AddMedicineButton({ suppliers }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Button icon="add" onClick={() => setIsOpen(true)}>
        Add medicine
      </Button>
      {isOpen && (
        <Dialog title="Add medicine" onClose={close}>
          <AddMedicineForm suppliers={suppliers} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

function AddMedicineForm({ suppliers, onClose }: Props & { onClose: () => void }) {
  const requestId = useRequestId();
  const headingId = useId();
  const [medicine, setMedicine] = useState(() => typedMedicine());
  const [stock, setStock] = useState({
    ...{ batchNo: '', mfgDate: '', expiry: '', packs: '', packMrp: '' },
    // The usual size for the chosen unit, until one is typed.
    packSize: null as string | null,
  });
  const [supplier, setSupplier] = useState('');
  const batch = { ...stock, packSize: stock.packSize ?? usualPackSize(medicine.unit) };
  const typed = { supplier, ...medicine, ...batch };
  const [sent, setSent] = useState(typed);
  const form = useForm(addNewMedicine, {
    getInput: () => {
      setSent(typed);
      return { requestId, ...typed };
    },
  });
  // A problem stays until its box is changed.
  const errors = Object.fromEntries(
    Object.entries(form.isPending ? {} : form.errors).filter(
      ([name]) => typed[name as keyof typeof typed] === sent[name as keyof typeof sent]
    )
  );
  return (
    <form onSubmit={form.onSubmit} onKeyDown={focusNextOnEnter} className="space-y-5">
      <MedicineFields
        medicine={medicine}
        onChange={(part) => setMedicine({ ...medicine, ...part })}
        errors={errors}
      />
      <section
        aria-labelledby={headingId}
        className="@container space-y-3 border-t border-line pt-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 id={headingId} className="font-semibold">
            First stock
          </h3>
          <p className="text-small text-quiet tabular-nums">
            {batchSum(batch, medicine.unit)}
          </p>
        </div>
        <BatchFields
          batch={batch}
          onChange={(part) => setStock({ ...stock, ...part })}
          errorOf={(name) => errors[name]}
        />
        <SupplierField
          suppliers={suppliers}
          value={supplier}
          onChange={setSupplier}
          error={errors.supplier}
        />
      </section>
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Add medicine</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
