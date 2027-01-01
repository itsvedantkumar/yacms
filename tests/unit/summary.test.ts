import { describe, expect, test } from 'vitest';
import {
  checkContent,
  checkDraft,
  missingForSigning,
  signingProblems,
  type SummaryContent,
} from '@/domain/summary';

const FULL: SummaryContent = {
  dischargeDate: '2026-12-27',
  dischargeType: 'routine',
  vitals: { temperature: '98.4 F', bp: '120/80' },
  diagnosis: 'Fever',
  treatment: 'IV fluids',
  medicines: [{ name: 'Paracetamol 500', dose: '1', when: 'After food', days: '3 days' }],
  followUp: 'After 5 days',
};
const row = { name: 'Paracetamol 500', dose: '1', when: 'Night', days: '5' };
const refused = (field: string) =>
  expect.objectContaining({ name: 'ValidationError', field });

describe('what is saved of a summary', () => {
  test('a good one stays as it is', () => expect(checkContent(FULL)).toEqual(FULL));

  test('is trimmed, without empty vitals and without rows that name no medicine', () => {
    expect(
      checkContent({
        dischargeDate: null,
        dischargeType: null,
        vitals: { temperature: ' 98.4 F ', pulse: '  ' },
        diagnosis: ' Fever\n',
        treatment: '  ',
        medicines: [
          { name: ' ', dose: '1', when: 'Night', days: '5' },
          { name: ' Syrup ', dose: ' 5 ml ', when: ' ', days: '' },
        ],
        followUp: '',
      })
    ).toEqual({
      dischargeDate: null,
      dischargeType: null,
      vitals: { temperature: '98.4 F' },
      diagnosis: 'Fever',
      treatment: '',
      medicines: [{ name: 'Syrup', dose: '5 ml', when: '', days: '' }],
      followUp: '',
    });
  });

  test('a text may be 4000 characters long, not more', () => {
    for (const field of ['diagnosis', 'treatment', 'followUp'] as const) {
      const text = 'x'.repeat(4000);
      expect(checkContent({ ...FULL, [field]: ` ${text} ` })[field]).toBe(text);
      expect(() => checkContent({ ...FULL, [field]: `${text}x` })).toThrow(
        refused(field)
      );
    }
  });

  test('a vital sign may be 20 characters long, not more', () => {
    for (const name of ['temperature', 'pulse', 'bp', 'respiratoryRate', 'spo2']) {
      const vitals = { [name]: 'x'.repeat(20) };
      expect(checkContent({ ...FULL, vitals }).vitals).toEqual(vitals);
      expect(() => checkContent({ ...FULL, vitals: { [name]: 'x'.repeat(21) } })).toThrow(
        refused(`vitals.${name}`)
      );
    }
  });

  test('the words about a medicine may be 100 characters long, in the row as typed', () => {
    for (const name of ['name', 'dose', 'when', 'days']) {
      const rowOf = (length: number) => ({ ...row, [name]: 'x'.repeat(length) });
      const medicines = [rowOf(100)];
      expect(checkContent({ ...FULL, medicines }).medicines).toEqual(medicines);
      // The row without a name is dropped, but the form still shows it.
      const typed = [row, { ...row, name: '' }, rowOf(101)];
      expect(() => checkContent({ ...FULL, medicines: typed })).toThrow(
        refused(`medicines.2.${name}`)
      );
    }
  });

  test('there may be 30 medicines, not more', () => {
    const rows = (count: number) => Array.from({ length: count }, () => row);
    const empty = { name: ' ', dose: '', when: '', days: '' };
    const most = { ...FULL, medicines: [...rows(30), empty] };
    expect(checkContent(most).medicines).toHaveLength(30);
    expect(() => checkContent({ ...FULL, medicines: rows(31) })).toThrow(
      refused('medicines')
    );
  });
});

test('signing needs the date, the type, the diagnosis, the treatment and the follow-up', () => {
  expect(missingForSigning(FULL)).toEqual([]);
  // Many patients go home without medicines, and vitals are not always taken.
  expect(missingForSigning({ ...FULL, vitals: {}, medicines: [] })).toEqual([]);
  expect(
    missingForSigning({
      ...FULL,
      ...{ dischargeDate: null, dischargeType: null },
      ...{ diagnosis: '', treatment: ' ', followUp: '' },
    })
  ).toEqual(['dischargeDate', 'dischargeType', 'diagnosis', 'treatment', 'followUp']);
  expect(missingForSigning({ ...FULL, dischargeType: null })).toEqual(['dischargeType']);
  expect(missingForSigning({ ...FULL, treatment: '' })).toEqual(['treatment']);
});

const problems = (content: Partial<SummaryContent>, today = '2026-12-27') =>
  signingProblems({ ...FULL, ...content }, '2026-12-24', today);

test('every box that stops the signature is named at once', () => {
  expect(problems({})).toEqual({});
  expect(
    problems({
      ...{ dischargeDate: null, dischargeType: null },
      ...{ diagnosis: '', treatment: '', followUp: '' },
    })
  ).toEqual({
    dischargeDate: 'Enter the date of discharge.',
    dischargeType: 'Choose the discharge type.',
    diagnosis: 'Write the diagnosis.',
    treatment: 'Write the treatment given.',
    followUp: 'Write the follow-up.',
  });
  // What cannot be saved cannot be signed either.
  expect(problems({ vitals: { bp: 'x'.repeat(21) } })).toEqual({
    'vitals.bp': 'Use at most 20 characters.',
  });
});

test('the discharge is on or after the day of admission, and signed not before it', () => {
  const before = 'The date of discharge is before the admission.';
  const future = 'The date of discharge is in the future.';
  expect(problems({ dischargeDate: '2026-12-23' })).toEqual({ dischargeDate: before });
  expect(problems({ dischargeDate: '2026-12-24' })).toEqual({});
  expect(problems({ dischargeDate: '2026-12-28' })).toEqual({ dischargeDate: future });
  const planned = { ...FULL, dischargeDate: '2026-12-28' };
  expect(checkDraft(planned, '2026-12-24')).toEqual(planned);
});

test('a row with a dose but no medicine is refused, and an empty one dropped', () => {
  const empty = { name: '', dose: ' ', when: '', days: '' };
  expect(
    checkDraft({ ...FULL, medicines: [empty, row] }, '2026-12-24').medicines
  ).toEqual([row]);
  for (const name of ['dose', 'when', 'days']) {
    const medicines = [empty, { ...empty, [name]: '1' }];
    expect(() => checkDraft({ ...FULL, medicines }, '2026-12-24')).toThrow(
      refused('medicines.1.name')
    );
  }
});
