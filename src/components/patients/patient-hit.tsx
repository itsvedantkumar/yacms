import type { Patient } from '@/services/patients';
import { PersonCell } from '../avatar';
import { ageAndSex } from '../format';

/** A patient in the list of the search, with what this person may see they owe. */
export type FoundPatient = PatientHit & { owedPaise: number };

/** The part of a patient that pickers and lists show. */
export type PatientHit = Pick<Patient, 'id' | 'uhid' | 'name' | 'sex' | 'dob' | 'phone'>;

export function toPatientHit(patient: PatientHit): PatientHit {
  const { id, uhid, name, sex, dob, phone } = patient;
  return { id, uhid, name, sex, dob, phone };
}

/** Name, and below it the patient ID, age, sex and phone number. */
export function PatientLines({ patient }: { patient: PatientHit }) {
  return (
    <PersonCell
      id={patient.id}
      name={patient.name}
      below={[patient.uhid, ageAndSex(patient), patient.phone].filter(Boolean).join(', ')}
    />
  );
}
