'use client';

import { SelectField, TextField } from '@/components/field';

export type DoctorOption = { id: number; name: string; speciality: string };

/** The fields as typed. The action reads them with `staySchema`. */
export type StayDraft = {
  doctorId: string;
  room: string;
  attendantName: string;
  attendantPhone: string;
};

type Props = {
  value: StayDraft;
  onChange: (value: StayDraft) => void;
  errors: Record<string, string>;
  doctors: DoctorOption[];
  autoFocus?: 'doctorId' | 'room';
};

export function StayFields({ value, onChange, errors, doctors, autoFocus }: Props) {
  const field = (key: keyof StayDraft) => ({
    value: value[key],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...value, [key]: event.target.value }),
    error: errors[key],
    autoFocus: autoFocus === key,
  });
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_200px] sm:gap-4">
        <SelectField label="Doctor" {...field('doctorId')}>
          <option value="" disabled>
            Choose
          </option>
          {doctors.map(({ id, name, speciality }) => (
            <option key={id} value={id}>
              {name}, {speciality}
            </option>
          ))}
        </SelectField>
        <TextField label="Room or bed" optional maxLength={100} {...field('room')} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
        <TextField
          label="Attendant’s name"
          optional
          maxLength={100}
          autoCapitalize="words"
          {...field('attendantName')}
        />
        <TextField
          label="Attendant’s phone"
          optional
          type="tel"
          maxLength={16}
          {...field('attendantPhone')}
        />
      </div>
    </>
  );
}
