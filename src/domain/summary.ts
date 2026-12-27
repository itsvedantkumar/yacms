import { ValidationError } from './errors';

/** What a discharge summary says, and when it is complete enough to sign. */

const VITALS = ['temperature', 'pulse', 'bp', 'respiratoryRate', 'spo2'] as const;
/** At discharge, in the words of whoever took them. */
export type Vitals = { [name in (typeof VITALS)[number]]?: string };

/** One row of "Medicines to take home". */
export type TakeHomeMedicine = {
  name: string;
  dose: string;
  when: string;
  /** For how long. */
  days: string;
};

export type SummaryContent = {
  dischargeDate: string | null;
  vitals: Vitals;
  diagnosis: string;
  treatment: string;
  medicines: TakeHomeMedicine[];
  followUp: string;
};

const MAX_VITAL = 20;
const MAX_WORDS = 100;
const MAX_TEXT = 4000;
const MAX_MEDICINES = 30;

/**
 * The content as it is saved: trimmed, without empty vitals and without medicines that have
 * no name. A refused part is reported as the field `diagnosis`, `vitals.<name>` or
 * `medicines.<index>.<name>`, with the index of the row as it was typed.
 */
export function checkContent(content: SummaryContent): SummaryContent {
  const vitals: Vitals = {};
  for (const name of VITALS) {
    const vital = checkText(content.vitals[name] ?? '', MAX_VITAL, `vitals.${name}`);
    if (vital) vitals[name] = vital;
  }
  const medicines = content.medicines.flatMap((row, index) => {
    if (!row.name.trim()) return [];
    const words = (name: keyof TakeHomeMedicine) =>
      checkText(row[name], MAX_WORDS, `medicines.${index}.${name}`);
    return {
      name: words('name'),
      dose: words('dose'),
      when: words('when'),
      days: words('days'),
    };
  });
  if (medicines.length > MAX_MEDICINES) {
    throw new ValidationError(`Enter at most ${MAX_MEDICINES} medicines.`, 'medicines');
  }
  return {
    dischargeDate: content.dischargeDate,
    vitals,
    diagnosis: checkText(content.diagnosis, MAX_TEXT, 'diagnosis'),
    treatment: checkText(content.treatment, MAX_TEXT, 'treatment'),
    medicines,
    followUp: checkText(content.followUp, MAX_TEXT, 'followUp'),
  };
}

function checkText(typed: string, max: number, field: string): string {
  const text = typed.trim();
  if (text.length > max) {
    throw new ValidationError(`Use at most ${max} characters.`, field);
  }
  return text;
}

const NEEDED = ['dischargeDate', 'diagnosis', 'treatment', 'followUp'] as const;

/** What a doctor must still fill in before signing. Vitals and medicines may stay empty. */
export function missingForSigning(content: SummaryContent): (typeof NEEDED)[number][] {
  return NEEDED.filter((name) => !content[name]?.trim());
}
