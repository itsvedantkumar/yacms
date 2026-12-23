import type { PatientDraft } from '@/components/patients/patient-fields';
import { istDate } from '@/domain/dates';
import type { Birth, Patient } from '@/services/patients';

/** From this age on, months are left out. */
const YEARS_ONLY_FROM = 5;

/** What the edit form starts with: the exact date of birth, or the age by now. */
export function draftOf(patient: Patient): PatientDraft {
  const { name, sex, dob, dobEstimated } = patient;
  const { years, months } = ageNow(dob);
  return {
    name,
    sex,
    years: dobEstimated ? String(years) : '',
    months: dobEstimated && months > 0 ? String(months) : '',
    dob: dobEstimated ? '' : dob,
    phone: patient.phone ?? '',
    address: patient.address ?? '',
    guardianName: patient.guardianName ?? '',
  };
}

/**
 * True when the age is still the one the form started with. Saving it would move the
 * estimated birth date to today's day and make the patient younger at every edit.
 */
export function isSameAge({ dob, dobEstimated }: Patient, birth: Birth): boolean {
  if (!dobEstimated || 'dob' in birth) return false;
  const { years, months } = ageNow(dob);
  return birth.years === years && (birth.months ?? 0) === months;
}

function ageNow(dob: string): { years: number; months: number } {
  const [year, month, day] = dob.split('-').map(Number);
  const [thisYear, thisMonth, today] = istDate().split('-').map(Number);
  const total = (thisYear! - year!) * 12 + thisMonth! - month! - (today! < day! ? 1 : 0);
  const years = Math.floor(total / 12);
  return { years, months: years < YEARS_ONLY_FROM ? total % 12 : 0 };
}
