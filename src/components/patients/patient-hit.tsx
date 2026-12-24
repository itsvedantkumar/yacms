import type { Patient } from '@/services/patients';
import { ageAndSex } from '../format';

/** The part of a patient that pickers and lists show. */
export type PatientHit = Pick<Patient, 'id' | 'uhid' | 'name' | 'sex' | 'dob' | 'phone'>;

export function toPatientHit(patient: PatientHit): PatientHit {
  const { id, uhid, name, sex, dob, phone } = patient;
  return { id, uhid, name, sex, dob, phone };
}

/** Name, and below it the patient ID, age, sex and phone number. */
export function PatientLines({ patient }: { patient: PatientHit }) {
  return (
    <div className="min-w-0">
      <div className="font-semibold wrap-break-word">{patient.name}</div>
      <div className="text-small text-quiet tabular-nums">
        {[patient.uhid, ageAndSex(patient), patient.phone].filter(Boolean).join(', ')}
      </div>
    </div>
  );
}
