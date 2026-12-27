import type { ComponentProps } from 'react';
import { SelectField } from '@/components/field';

/** A doctor whom this login may be linked to. */
export type DoctorOption = { id: number; name: string };

type Props = {
  role: 'doctor' | 'owner';
  doctors: DoctorOption[];
} & Omit<ComponentProps<typeof SelectField>, 'label' | 'hint' | 'name' | 'children'>;

/** Whom a login signs for: a doctor always for one, an owner perhaps for nobody. */
export function DoctorSelect({ role, doctors, ...select }: Props) {
  const isDoctor = role === 'doctor';
  const doctorHint =
    doctors.length === 0
      ? 'There is no doctor without a login. Add the doctor first, under Doctors.'
      : undefined;
  return (
    <SelectField
      name="doctorId"
      label={isDoctor ? 'Which doctor' : 'Signs discharge summaries as'}
      hint={isDoctor ? doctorHint : 'Only for an owner who is also a doctor here.'}
      {...select}
    >
      <option value="" disabled={isDoctor}>
        {isDoctor ? 'Choose' : 'Nobody'}
      </option>
      {doctors.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </SelectField>
  );
}
