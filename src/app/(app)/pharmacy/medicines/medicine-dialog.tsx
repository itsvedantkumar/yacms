'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import type { Medicine } from '@/services/stock';
import { saveThisMedicine } from './actions';
import { MedicineFields } from './medicine-fields';
import { typedMedicine } from './typed-medicine';

type Props = {
  medicine?: Medicine;
  /** For a new medicine, the name typed so far. */
  name?: string;
  onClose: () => void;
  onSaved: (saved: Pick<Medicine, 'id' | 'name' | 'manufacturer' | 'unit'>) => void;
};

/**
 * Changes a medicine, or adds one in the middle of a delivery, which brings its stock. The
 * medicine list adds one together with its first stock (`AddMedicineButton`).
 */
export function MedicineDialog({ medicine, name, onClose, onSaved }: Props) {
  const [value, setValue] = useState(() => typedMedicine(medicine, name));
  const form = useForm(saveThisMedicine, {
    getInput: () => ({ medicineId: medicine?.id, ...value }),
    onDone: (data) =>
      onSaved({
        id: data!.medicineId,
        name: value.name.trim(),
        manufacturer: value.manufacturer.trim() || null,
        unit: value.unit,
      }),
  });
  return (
    <Dialog title={medicine ? 'Edit medicine' : 'Add medicine'} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="space-y-5">
        <MedicineFields
          medicine={value}
          onChange={(part) => setValue({ ...value, ...part })}
          errors={form.errors}
        />
        {medicine && (
          <TickBox
            label="No longer sold"
            hint="Hides it on the sale screen"
            checked={!value.isActive}
            onChange={(event) => setValue({ ...value, isActive: !event.target.checked })}
          />
        )}
        <FormError state={form.state} />
        <DialogButtons>
          <SubmitButton isPending={form.isPending}>
            {medicine ? 'Save changes' : 'Add medicine'}
          </SubmitButton>
          <Button onClick={onClose}>Go back</Button>
        </DialogButtons>
      </form>
    </Dialog>
  );
}
