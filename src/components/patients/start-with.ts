import type { PatientDraft } from './patient-fields';

/** What was searched for is the name, the phone number or, with other digits, an ID. */
export function startWith(typed: string): Partial<PatientDraft> {
  if (/^\d{10}$/.test(typed)) return { phone: typed };
  return !typed || /\d/.test(typed) ? {} : { name: typed };
}
