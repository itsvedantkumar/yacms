'use client';

import type { patients } from '@/db/schema';
import { ChoiceCards } from '../choice-cards';
import { FieldGrid, TextField } from '../field';
import { SEX_LABELS } from '../format';

type Sex = (typeof patients.$inferSelect)['sex'];

/** The fields as typed. The action reads them with `patientSchema`. */
export type PatientDraft = {
  name: string;
  sex: Sex | null;
  years: string;
  months: string;
  /** Exact date of birth; wins over the age when filled in. */
  dob: string;
  phone: string;
  address: string;
  guardianName: string;
};
export const NEW_PATIENT: PatientDraft = {
  name: '',
  sex: null,
  years: '',
  months: '',
  dob: '',
  phone: '',
  address: '',
  guardianName: '',
};

type Props = {
  value: PatientDraft;
  onChange: (value: PatientDraft) => void;
  errors: Record<string, string>;
  /** Only what is needed at the counter: no date of birth, guardian or address. */
  short?: boolean;
};

const SEX_CHOICES = (Object.keys(SEX_LABELS) as Sex[]).map((value) => ({
  value,
  label: SEX_LABELS[value],
}));

export function PatientFields({ value, onChange, errors, short = false }: Props) {
  const text = (key: Exclude<keyof PatientDraft, 'sex'>) => ({
    value: value[key],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...value, [key]: event.target.value }),
    error: errors[key],
  });
  // Only a small child's age is told in months.
  const hasMonths = /^\s*[0-2]\s*$/.test(value.years) || value.months || errors.months;
  const phone = (
    <TextField
      label="Phone number"
      optional
      type="tel"
      maxLength={16}
      {...text('phone')}
    />
  );
  return (
    <>
      <TextField label="Name" maxLength={100} autoCapitalize="words" {...text('name')} />
      <ChoiceCards
        legend="Sex"
        columns={3}
        choices={SEX_CHOICES}
        value={value.sex}
        onChange={(sex) => onChange({ ...value, sex })}
        error={errors.sex}
      />
      <FieldGrid onPhone>
        <TextField
          label="Age in years"
          hint="For a baby type 0, then the months."
          inputMode="numeric"
          maxLength={3}
          {...text('years')}
          error={errors.age}
        />
        {hasMonths && (
          <TextField
            label="Months"
            optional
            inputMode="numeric"
            maxLength={2}
            {...text('months')}
          />
        )}
      </FieldGrid>
      {short ? (
        phone
      ) : (
        <>
          <FieldGrid>
            {phone}
            <TextField
              label="Date of birth"
              optional
              hint="If the exact date is known. It gives the age."
              type="date"
              {...text('dob')}
            />
          </FieldGrid>
          <TextField
            label="Guardian's name"
            optional
            autoCapitalize="words"
            maxLength={100}
            {...text('guardianName')}
          />
          <TextField label="Address" optional maxLength={300} {...text('address')} />
        </>
      )}
    </>
  );
}
