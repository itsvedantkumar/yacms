'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FieldGrid, SelectField, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import { MEDICINE_UNITS, type MedicineUnit } from '@/domain/stock';
import type { Medicine } from '@/services/stock';
import { saveThisMedicine } from './actions';

/** In basis points, as `medicines.gst_rate_bp`. */
const GST_RATES = [0, 500, 1800];

/** Adds a medicine or, with `medicine`, changes its details. */
export function MedicineButton({ medicine }: { medicine?: Medicine }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      <Button icon={medicine ? 'edit' : 'add'} onClick={() => setIsOpen(true)}>
        {medicine ? 'Edit medicine' : 'Add medicine'}
      </Button>
      {isOpen && (
        <MedicineDialog
          medicine={medicine}
          onClose={close}
          onSaved={({ id }) => {
            close();
            // A new medicine has no stock yet, so that is asked for next.
            if (!medicine) router.push(`/pharmacy/stock-in?medicine=${id}`);
          }}
        />
      )}
    </>
  );
}

type DialogProps = {
  medicine?: Medicine;
  /** For a new medicine, the name typed so far. */
  name?: string;
  onClose: () => void;
  onSaved: (saved: Pick<Medicine, 'id' | 'name' | 'manufacturer' | 'unit'>) => void;
};

export function MedicineDialog({ medicine, name = '', onClose, onSaved }: DialogProps) {
  const [value, setValue] = useState({
    name: medicine?.name ?? name,
    manufacturer: medicine?.manufacturer ?? '',
    unit: (medicine?.unit ?? 'tablet') as MedicineUnit,
    reorderLevel: String(medicine?.reorderLevel ?? ''),
    gstRateBp: medicine?.gstRateBp ?? 500,
    hsn: medicine?.hsn ?? '3004',
    scheduleH1: medicine?.scheduleH1 ?? false,
    isActive: medicine?.isActive ?? true,
  });
  const change = (part: Partial<typeof value>) => setValue({ ...value, ...part });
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
        <TextField
          label="Name and strength"
          placeholder="Paracetamol 500"
          autoCapitalize="words"
          maxLength={100}
          value={value.name}
          onChange={(event) => change({ name: event.target.value })}
          error={form.errors.name}
        />
        <TextField
          label="Manufacturer"
          optional
          autoCapitalize="words"
          maxLength={100}
          value={value.manufacturer}
          onChange={(event) => change({ manufacturer: event.target.value })}
          error={form.errors.manufacturer}
        />
        <FieldGrid onPhone>
          <SelectField
            label="Counted in"
            value={value.unit}
            onChange={(event) => change({ unit: event.target.value as MedicineUnit })}
            error={form.errors.unit}
          >
            {MEDICINE_UNITS.map((unit) => (
              <option key={unit}>{unit}</option>
            ))}
          </SelectField>
          <TextField
            label="Running low at"
            inputMode="numeric"
            maxLength={6}
            placeholder="0"
            value={value.reorderLevel}
            onChange={(event) => change({ reorderLevel: event.target.value })}
            error={form.errors.reorderLevel}
            hint="Then it is in “Running low”"
          />
          <SelectField
            label="GST rate"
            value={value.gstRateBp}
            onChange={(event) => change({ gstRateBp: Number(event.target.value) })}
            error={form.errors.gstRateBp}
          >
            {GST_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {rate / 100}%
              </option>
            ))}
          </SelectField>
          <TextField
            label="HSN code"
            inputMode="numeric"
            maxLength={8}
            value={value.hsn}
            onChange={(event) => change({ hsn: event.target.value })}
            error={form.errors.hsn}
          />
        </FieldGrid>
        <TickBox
          label="Schedule H1 medicine"
          hint="Sold only with the name of the doctor who prescribed it"
          checked={value.scheduleH1}
          onChange={(event) => change({ scheduleH1: event.target.checked })}
        />
        {medicine && (
          <TickBox
            label="No longer sold"
            hint="Hides it on the sale screen"
            checked={!value.isActive}
            onChange={(event) => change({ isActive: !event.target.checked })}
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
