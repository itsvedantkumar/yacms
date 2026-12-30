'use client';

import { useState } from 'react';
import { TextButton } from '@/components/button';
import { FieldGrid, SelectField, TextField } from '@/components/field';

export type Doctor = { id: number; name: string };
/** `choice` is a doctor's id, `OTHER`, or empty. `name` is with the address. */
export type PrescriberDraft = { choice: string; name: string };
export const NO_PRESCRIBER: PrescriberDraft = { choice: '', name: '' };
const OTHER = 'other';

export function prescriberInput({ choice, name }: PrescriberDraft) {
  return {
    doctorId: choice && choice !== OTHER ? Number(choice) : undefined,
    prescriberName: choice === OTHER ? name : '',
  };
}

type Props = {
  doctors: Doctor[];
  value: PrescriberDraft;
  onChange: (value: PrescriberDraft) => void;
  /** The Schedule H1 medicines on the bill. With any, the doctor must be given. */
  h1Names: string[];
  error?: string;
};

/** Who prescribed the medicines: asked for when the law wants it, else on request. */
export function PrescriberFields({ doctors, value, onChange, h1Names, error }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const isNeeded = h1Names.length > 0;
  if (!isNeeded && !isOpen && value.choice === '') {
    return (
      <TextButton className="-my-2.5" onClick={() => setIsOpen(true)}>
        Add prescribing doctor
      </TextButton>
    );
  }
  const isOther = value.choice === OTHER;
  return (
    <>
      <FieldGrid>
        <SelectField
          label="Prescribed by"
          optional={!isNeeded}
          hint={isNeeded ? `Needed for ${h1Names.join(', ')}` : undefined}
          value={value.choice}
          onChange={(event) => onChange({ ...value, choice: event.target.value })}
          error={isOther ? undefined : error}
        >
          <option value="">{isNeeded ? 'Choose' : 'Not given'}</option>
          {doctors.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
          <option value={OTHER}>Another doctor</option>
        </SelectField>
      </FieldGrid>
      {isOther && (
        <TextField
          label="Doctor's name and address"
          hint={isNeeded ? 'The Schedule H1 register needs both.' : undefined}
          autoCapitalize="words"
          autoFocus
          maxLength={200}
          value={value.name}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
          error={error}
        />
      )}
    </>
  );
}
