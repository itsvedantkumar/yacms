'use client';

import { FieldGrid, SelectField, TextField } from '@/components/field';
import { TickBox } from '@/components/tick-box';
import { MEDICINE_UNITS, type MedicineUnit } from '@/domain/stock';
import type { TypedMedicine } from './typed-medicine';

/** In basis points, as `medicines.gst_rate_bp`. */
const GST_RATES = [0, 500, 1800];

type Props = {
  medicine: TypedMedicine;
  onChange: (part: Partial<TypedMedicine>) => void;
  errors: Record<string, string>;
};

export function MedicineFields({ medicine, onChange, errors }: Props) {
  return (
    <>
      <TextField
        label="Name and strength"
        placeholder="Paracetamol 500"
        autoCapitalize="words"
        maxLength={100}
        value={medicine.name}
        onChange={(event) => onChange({ name: event.target.value })}
        error={errors.name}
      />
      <TextField
        label="Manufacturer"
        optional
        autoCapitalize="words"
        maxLength={100}
        value={medicine.manufacturer}
        onChange={(event) => onChange({ manufacturer: event.target.value })}
        error={errors.manufacturer}
      />
      <FieldGrid onPhone>
        <SelectField
          label="Counted in"
          value={medicine.unit}
          onChange={(event) => onChange({ unit: event.target.value as MedicineUnit })}
          error={errors.unit}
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
          value={medicine.reorderLevel}
          onChange={(event) => onChange({ reorderLevel: event.target.value })}
          error={errors.reorderLevel}
          hint="Then it is in “Running low”"
        />
        <SelectField
          label="GST rate"
          value={medicine.gstRateBp}
          onChange={(event) => onChange({ gstRateBp: Number(event.target.value) })}
          error={errors.gstRateBp}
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
          value={medicine.hsn}
          onChange={(event) => onChange({ hsn: event.target.value })}
          error={errors.hsn}
        />
      </FieldGrid>
      <TickBox
        label="Schedule H1 medicine"
        hint="Sold only with the name of the doctor who prescribed it"
        checked={medicine.scheduleH1}
        onChange={(event) => onChange({ scheduleH1: event.target.checked })}
      />
    </>
  );
}
