'use client';

import { SelectField, TextField } from '@/components/field';

export type Doctor = { id: number; name: string };
/** `doctor` is an id as text, empty for nobody, or `OTHER` with a typed `name`. */
export type ReferrerDraft = { doctor: string; name: string };
export const NO_REFERRER: ReferrerDraft = { doctor: '', name: '' };
const OTHER = 'other';

type Props = {
  doctors: Doctor[];
  value: ReferrerDraft;
  onChange: (value: ReferrerDraft) => void;
  error?: string;
};

export function ReferrerFields({ doctors, value, onChange, error }: Props) {
  return (
    <div className="grid gap-x-3 gap-y-5 md:grid-cols-2">
      <SelectField
        label="Referred by"
        optional
        value={value.doctor}
        onChange={(event) => onChange({ ...value, doctor: event.target.value })}
      >
        <option value="">No doctor</option>
        {doctors.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
        <option value={OTHER}>Another doctor</option>
      </SelectField>
      {value.doctor === OTHER && (
        <TextField
          label="Doctor's name"
          autoFocus
          autoCapitalize="words"
          maxLength={100}
          value={value.name}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
          error={error}
        />
      )}
    </div>
  );
}

/** The `doctorId` and `prescriberName` of the action's input. */
export function referrerInput({ doctor, name }: ReferrerDraft) {
  if (doctor === OTHER) return { prescriberName: name };
  return { doctorId: doctor || undefined, prescriberName: '' };
}
