import { z } from 'zod';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/errors';
import { priceSchema, rupeesSchema } from '@/domain/form-schemas';
import { PHOTOS_PER_PRESCRIPTION } from '@/domain/photo-limits';
import { MAX_SITTING_PATIENTS, TIME_PATTERN, WEEKDAYS } from '@/domain/sittings';
import { GST_RATES, MEDICINE_UNITS, parseExpiry, parseMfgMonth } from '@/domain/stock';
import { CHANGES_PER_DRAFT, PATIENTS_PER_DRAFT } from '@/services/assistant-links';
import { isCalendarDay } from '@/services/patients';
import { BILL_PHOTOS_PER_DELIVERY } from '@/services/photos';
import type { LinkArea } from './areas';

/*
 * The arguments of the tools. The rules of the clinic are in the services; here is only
 * what has to hold before a service can be asked. The descriptions reach the assistant.
 */

/** The largest `integer` of the database, which answers a larger one with an error. */
const MAX_ID = 2_147_483_647;

const idOf = (what: string) => z.int().min(1).max(MAX_ID).describe(`Id of ${what}.`);

/**
 * The database takes neither control characters nor half of a surrogate pair. The others
 * make a summary look different from what is saved: they turn the rest of the line around,
 * draw as a blank although they are none, or do not show at all. The joiners U+200C and
 * U+200D may be there, because Indian scripts need them.
 */
export const NOT_PLAIN =
  /(?![\u200C\u200D])[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Default_Ignorable_Code_Point}\u2800\uFFF9-\uFFFC]/u;

/** On one line, so that no text can add a line of its own to the summary. */
const text = (max: number) =>
  z
    .string()
    .overwrite((typed) => typed.replace(/\s+/g, ' ').trim())
    .max(max)
    .refine((typed) => !NOT_PLAIN.test(typed), 'must be plain text.');
export const filledText = (max: number) => text(max).min(1);
/** Not one of invisible characters only. Empty where the name may be left out. */
const nameText = (max: number) =>
  text(max).refine(
    (typed) => typed === '' || /[\p{L}\p{N}]/u.test(typed),
    'must contain a letter or a digit.'
  );
const filledName = (max: number) => nameText(max).min(1);

/** What the app reads from typed text, or its own words for what it cannot read. */
const readAs = (read: (typed: string) => string) =>
  z
    .string()
    .max(10)
    .transform((typed, context) => {
      try {
        return read(typed);
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        context.addIssue({ code: 'custom', message: error.message });
        return z.NEVER;
      }
    });

/** In paise from here on. */
const amount = (schema: typeof rupeesSchema) =>
  z
    .union([z.number(), z.string().max(20)], {
      error: 'must be an amount in rupees, such as 125.50.',
    })
    .transform(String)
    .pipe(schema);
const rupees = amount(rupeesSchema);

/** As the upload answered it: `holdPhotos` compares it as text. */
const photoId = z.uuid().toLowerCase();

const time = z.string().regex(TIME_PATTERN, 'must be HH:MM, 24 hours.');
const patientsPerSitting = z
  .int()
  .min(1)
  .max(MAX_SITTING_PATIENTS)
  .describe('Most patients booked in one sitting.');

/** `monday`, as the assistant names it. */
export const dayWord = ({ long }: { long: string }) => long.toLowerCase();

/** Those the Medicines screen offers, and so can show. */
const GST_PERCENTS = GST_RATES.map((rateBp) => rateBp / 100);

const medicineFields = {
  manufacturer: nameText(100).optional().describe('As printed.'),
  unit: z
    .enum(MEDICINE_UNITS)
    .optional()
    .describe('What stock is counted in. A new medicine: tablet.'),
  gstPercent: z
    .literal(GST_PERCENTS, { error: `must be one of ${GST_PERCENTS.join(', ')}.` })
    .optional()
    .describe('GST rate. A new medicine: 5.'),
  hsn: z
    .string()
    .regex(/^\d{4,8}$/, 'must have 4 to 8 digits.')
    .optional()
    .describe('HSN code, 4 to 8 digits. A new medicine: 3004.'),
  scheduleH1: z
    .boolean()
    .optional()
    .describe('Whether it is a Schedule H1 medicine. A new medicine: false.'),
  runningLowAt: z
    .int()
    .min(0)
    .max(1_000_000)
    .optional()
    .describe('Units left at which the app says it runs low. A new medicine: 0.'),
};

const NAME_WITH_STRENGTH = 'Name with strength, such as "Paracetamol 500".';

const stockChange = z
  .strictObject({
    type: z.literal('stock').describe('Packs of one batch that came in.'),
    medicineId: idOf('the medicine, from find_medicines').optional(),
    newMedicine: z
      .strictObject({
        name: filledName(100).describe(NAME_WITH_STRENGTH),
        ...medicineFields,
      })
      .optional()
      .describe('Instead of medicineId, for a medicine that is not on the list.'),
    batchNo: filledName(40).describe('Batch number exactly as printed.'),
    expiry: readAs(parseExpiry).describe('Printed expiry month, MM/YYYY.'),
    manufactured: readAs(parseMfgMonth)
      .optional()
      .describe('Printed month of manufacture, MM/YYYY. Leave out when not printed.'),
    packSize: z
      .int()
      .min(1)
      .max(9999)
      .describe('Tablets or capsules in one pack; 1 for a bottle, tube or vial.'),
    packMrp: rupees.describe('MRP printed on one pack, in rupees, such as 32.50.'),
    packs: z.int().min(1).max(1_000_000).describe('How many packs came.'),
  })
  .refine(
    ({ medicineId, newMedicine }) =>
      (medicineId === undefined) !== (newMedicine === undefined),
    'give either medicineId or newMedicine, and not both.'
  );

const medicineChange = z
  .strictObject({
    type: z
      .literal('medicine')
      .describe('A new medicine without stock, or, with an id, changes to one.'),
    id: idOf('the medicine to change, from find_medicines').optional(),
    name: filledName(100).optional().describe(NAME_WITH_STRENGTH),
    ...medicineFields,
  })
  .superRefine(needs('name'));

const doctorChange = z
  .strictObject({
    type: z
      .literal('doctor')
      .describe(
        'A new doctor (name, speciality and newFee are needed), or, with an id, changes to one.'
      ),
    id: idOf('the doctor to change, from list_doctors').optional(),
    name: filledName(100).optional().describe('Name of the doctor.'),
    speciality: filledText(100).optional().describe('Such as ENT.'),
    qualification: text(100).optional().describe('Degrees, such as MBBS, MS.'),
    registrationNo: text(100).optional().describe('Number at the medical council.'),
    newFee: rupees.optional().describe('Fee of a new visit, in rupees.'),
    followUpFee: rupees
      .optional()
      .describe('Fee of a follow-up, in rupees. A new doctor: 0.'),
    followUpDays: z
      .int()
      .min(0)
      .max(365)
      .optional()
      .describe('Days after a visit in which the follow-up fee holds. A new doctor: 7.'),
    addSittings: z
      .array(
        z.strictObject({
          days: z
            .array(z.enum(WEEKDAYS.map(dayWord)))
            .min(1)
            .max(7)
            .refine((days) => new Set(days).size === days.length, 'name each day once.')
            .describe('Every weekday with these hours.'),
          start: time.describe('HH:MM, 24 hours.'),
          end: time.describe('HH:MM, 24 hours.'),
          maxPatients: patientsPerSitting.default(20),
        })
      )
      .max(14)
      .optional()
      .describe('New sittings: the same hours on each of the days.'),
    changeSittings: z
      .array(
        z.strictObject({
          sittingId: idOf('the sitting, from list_doctors'),
          start: time.optional().describe('HH:MM, 24 hours.'),
          end: time.optional().describe('HH:MM, 24 hours.'),
          maxPatients: patientsPerSitting.optional(),
        })
      )
      .max(14)
      .optional()
      .describe('Only with an id. To move a sitting to another day, remove and add it.'),
    removeSittings: z
      .array(idOf('the sitting, from list_doctors'))
      .max(14)
      .optional()
      .describe('Only with an id. Stops new bookings; visits already booked stay.'),
  })
  .superRefine(needs('name', 'speciality', 'newFee'))
  .superRefine(({ id, changeSittings, removeSittings }, context) => {
    if (id !== undefined) return;
    for (const [name, value] of Object.entries({ changeSittings, removeSittings })) {
      if (value === undefined) continue;
      const message = 'only with the id of a doctor.';
      context.addIssue({ code: 'custom', path: [name], message });
    }
  });

const priceChange = z
  .strictObject({
    type: z
      .literal('price')
      .describe(
        'A new line of a price list (list, name and price are needed), or, with an id, changes to one.'
      ),
    id: idOf('the line to change, from list_prices').optional(),
    list: z.enum(['opd', 'ipd', 'lab']).optional().describe('Only for a new line.'),
    name: filledName(100).optional().describe('What the price is for.'),
    price: amount(priceSchema).optional().describe('In rupees.'),
  })
  .superRefine(needs('list', 'name', 'price'))
  .refine(({ id, list }) => id === undefined || list === undefined, {
    path: ['list'],
    error: 'cannot be changed. Leave it out.',
  });

const patientChange = z
  .strictObject({
    type: z
      .literal('patient')
      .describe(
        `A new patient, at most ${PATIENTS_PER_DRAFT} in one prepare. Give dob, or ageYears with ageMonths if known.`
      ),
    name: filledName(100).describe('Full name of the patient.'),
    sex: z.enum(['male', 'female', 'other']).describe('As told or written.'),
    ageYears: z
      .int()
      .min(0)
      .max(120)
      .optional()
      .describe('Completed years; 0 for a baby.'),
    ageMonths: z.int().min(0).max(11).optional().describe('Months on top of ageYears.'),
    dob: z.string().max(10).optional().describe('Date of birth, YYYY-MM-DD.'),
    phone: z.string().trim().max(20).optional().describe('10-digit mobile number.'),
    address: text(300).optional().describe('Postal address.'),
    guardianName: nameText(100)
      .optional()
      .describe('Name of a parent, spouse or guardian.'),
  })
  .refine(
    ({ dob, ageYears, ageMonths }) =>
      dob === undefined
        ? ageYears !== undefined
        : ageYears === undefined && ageMonths === undefined,
    'give either dob or ageYears, and not both.'
  );

const prescriptionChange = z.strictObject({
  type: z
    .literal('prescription')
    .describe('Photos of one prescription, kept on the file of a registered patient.'),
  patientNo: filledText(30).describe(
    "The patient number from the patient's card or a receipt: all of it, or its digits alone."
  ),
  photos: z
    .array(photoId)
    .min(1)
    .max(PHOTOS_PER_PRESCRIPTION)
    .describe('Ids from the photo upload, in the order of the pages.'),
  writtenOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD.')
    .optional()
    .describe('The date written on it. Leave out for today.'),
});

/** From 2000 on: the database has no year 0, which `isCalendarDay` takes. */
const day = z
  .string()
  .refine(
    (typed) => isCalendarDay(typed) && typed >= '2000-01-01',
    'must be a day that exists, as YYYY-MM-DD.'
  );
const bookingDay = day.describe(
  'YYYY-MM-DD, from today to 30 days ahead, on the weekday of the sitting.'
);
const freeSitting = idOf('the sitting, from list_sittings');
const patientNumber = filledText(30).describe(
  'The patient number, from find_patients or as the person tells it.'
);

const visitChange = z.strictObject({
  type: z
    .literal('visit')
    .describe('Books a visit of a registered patient. The desk collects the fee.'),
  patientNo: patientNumber,
  sittingId: freeSitting,
  date: bookingDay,
  visitType: z
    .enum(['new', 'follow_up'])
    .optional()
    .describe('Leave out, unless the person says which: the app knows who follows up.'),
});

const moveVisitChange = z.strictObject({
  type: z
    .literal('move_visit')
    .describe('Moves a visit without a bill to another sitting of the same doctor.'),
  visitId: idOf('the visit, from list_visits or find_patients'),
  sittingId: freeSitting,
  date: bookingDay,
});

const cancelVisitChange = z.strictObject({
  type: z.literal('cancel_visit').describe('Cancels a visit without a bill.'),
  visitId: idOf('the visit, from list_visits or find_patients'),
  reason: filledText(300).describe('Why it is cancelled, as the person says.'),
});

const dayOffChange = z.strictObject({
  type: z
    .literal('day_off')
    .describe('Marks a doctor away on days, or back. Visits already booked stay.'),
  doctorId: idOf('the doctor, from list_sittings'),
  dates: z
    .array(day)
    .min(1)
    .max(31)
    .refine((dates) => new Set(dates).size === dates.length, 'name each day once.')
    .describe('The days, from today on, each as YYYY-MM-DD.'),
  away: z.boolean().describe('true: away on these days. false: back on them.'),
});

const patientDetailsChange = z
  .strictObject({
    type: z
      .literal('patient_details')
      .describe(
        'Corrects details of a registered patient. Give only what changes; nothing can be emptied.'
      ),
    patientNo: patientNumber,
    name: filledName(100).optional().describe('Full name of the patient.'),
    sex: z.enum(['male', 'female', 'other']).optional().describe('As told or written.'),
    ageYears: z
      .int()
      .min(0)
      .max(120)
      .optional()
      .describe('Completed years; 0 for a baby. Not together with dob.'),
    ageMonths: z.int().min(0).max(11).optional().describe('Months on top of ageYears.'),
    dob: z.string().max(10).optional().describe('Date of birth, YYYY-MM-DD.'),
    phone: z
      .string()
      .trim()
      .min(1)
      .max(20)
      .optional()
      .describe('10-digit mobile number.'),
    address: filledText(300).optional().describe('Postal address.'),
    guardianName: filledName(100)
      .optional()
      .describe('Name of a parent, spouse or guardian.'),
  })
  .refine(
    (change) => Object.keys(change).length > 2,
    'give at least one field to change.'
  )
  .refine(
    ({ dob, ageYears }) => dob === undefined || ageYears === undefined,
    'give either dob or ageYears, and not both.'
  )
  .refine(
    ({ ageYears, ageMonths }) => ageMonths === undefined || ageYears !== undefined,
    {
      path: ['ageMonths'],
      error: 'only together with ageYears.',
    }
  );

/** A new record needs `names`; for one that exists, at least one field must be given. */
function needs<Name extends string>(...names: Name[]) {
  return (
    change: { id?: number; type: string } & Partial<Record<Name, unknown>>,
    context: z.RefinementCtx
  ) => {
    if (change.id === undefined) {
      for (const name of names) {
        if (change[name] !== undefined) continue;
        const message = 'is needed for a new one.';
        context.addIssue({ code: 'custom', path: [name], message });
      }
    } else if (Object.keys(change).length <= 2) {
      const message = 'give at least one field to change.';
      context.addIssue({ code: 'custom', message });
    }
  };
}

const CHANGES = {
  stock: stockChange,
  medicine: medicineChange,
  doctor: doctorChange,
  price: priceChange,
  patient: patientChange,
  prescription: prescriptionChange,
  visit: visitChange,
  move_visit: moveVisitChange,
  cancel_visit: cancelVisitChange,
  day_off: dayOffChange,
  patient_details: patientDetailsChange,
};
export type ChangeType = keyof typeof CHANGES;
export type Change = z.output<(typeof CHANGES)[ChangeType]>;
export type ChangeOf<Type extends ChangeType> = z.output<(typeof CHANGES)[Type]>;

export const AREA_OF: Record<ChangeType, LinkArea> = {
  stock: 'stock',
  medicine: 'stock',
  doctor: 'doctors',
  price: 'prices',
  patient: 'patients',
  prescription: 'prescriptions',
  visit: 'visits',
  move_visit: 'visits',
  cancel_visit: 'visits',
  day_off: 'days_off',
  patient_details: 'patient_details',
};

const CHANGE_TYPES = Object.keys(CHANGES) as ChangeType[];

/** A change with its place in what the assistant sent, from 1. */
export type Numbered<Type extends ChangeType = ChangeType> = {
  position: number;
  change: ChangeOf<Type>;
};

export const numbered = (changes: Change[]): Numbered[] =>
  changes.map((change, index) => ({ position: index + 1, change }));

export const ofType = <Type extends ChangeType>(changes: Numbered[], type: Type) =>
  changes.filter((entry): entry is Numbered<Type> => entry.change.type === type);

/** Refused by a rule of the clinic. The message names the change that has to be corrected. */
export class ChangeRefused extends Error {}

/** Whether staff, and so the assistant, may read the message. */
export const isRefusal = (error: unknown): error is Error =>
  error instanceof ValidationError ||
  error instanceof NotFoundError ||
  error instanceof ConflictError ||
  error instanceof ForbiddenError;

/** Runs the work for one change, so that a refusal says which one it was. */
export async function forChange<Result>(
  position: number,
  what: string,
  work: () => Result | Promise<Result>
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (!isRefusal(error)) throw error;
    throw new ChangeRefused(`Change ${position} (${what}): ${error.message}`);
  }
}

export const count = (number: number, word: string) =>
  `${number} ${word}${number === 1 ? '' : 's'}`;

/** How many changes these are for the limits: by the work, not by the entries. */
export const countChanges = (changes: Change[]): number =>
  changes.reduce((count, change) => count + 1 + moreIn(change), 0);

function moreIn(change: Change): number {
  if (change.type === 'day_off') return change.dates.length - 1;
  if (change.type !== 'doctor') return 0;
  const { addSittings = [], changeSittings = [], removeSittings = [] } = change;
  const added = addSittings.reduce((count, { days }) => count + days.length, 0);
  return added + changeSittings.length + removeSittings.length;
}

const SITTINGS_COUNT =
  'Each weekday of a new sitting and each changed or removed sitting counts as one more change.';
const DAYS_COUNT = "Each day of a doctor's days off counts as one change.";

const prepareShape = {
  supplier: nameText(100)
    .optional()
    .describe('Who the stock came from, if it is written.'),
  billPhotos: z
    .array(photoId)
    .min(1)
    .max(BILL_PHOTOS_PER_DELIVERY)
    .optional()
    .describe(
      "Ids from the photo upload: photos of the supplier's bill, kept with this delivery. Only together with stock changes."
    ),
  changes: z
    .array(
      z.discriminatedUnion(
        'type',
        [
          stockChange,
          medicineChange,
          doctorChange,
          priceChange,
          patientChange,
          prescriptionChange,
          visitChange,
          moveVisitChange,
          cancelVisitChange,
          dayOffChange,
          patientDetailsChange,
        ],
        { error: `must be one of ${CHANGE_TYPES.join(', ')}.` }
      )
    )
    .min(1)
    .refine((changes) => countChanges(changes) <= CHANGES_PER_DRAFT, {
      error: ({ input }) => {
        const hasDaysOff = (input as Change[]).some(({ type }) => type === 'day_off');
        const counted = hasDaysOff ? `${SITTINGS_COUNT} ${DAYS_COUNT}` : SITTINGS_COUNT;
        return `At most ${CHANGES_PER_DRAFT} changes fit in one prepare. ${counted} Prepare and save a part, then prepare the rest. For more sittings of a new doctor, use the id that save gives.`;
      },
    }),
};

export const prepareSchema = z.strictObject(prepareShape);
export type DraftContent = z.output<typeof prepareSchema>;

/** `prepare` as a link of these areas is shown it. */
export function prepareSchemaFor(areas: LinkArea[]): z.ZodType {
  const [first, ...others] = CHANGE_TYPES.filter((type) =>
    areas.includes(AREA_OF[type])
  ).map((type) => CHANGES[type]);
  const changes = z
    .array(z.discriminatedUnion('type', [first!, ...others]))
    .min(1)
    .max(CHANGES_PER_DRAFT)
    .describe(
      [
        'All changes that belong together, saved together or not at all.',
        ...(areas.includes('doctors') ? [SITTINGS_COUNT] : []),
        ...(areas.includes('days_off') ? [DAYS_COUNT] : []),
      ].join(' ')
    );
  return z.strictObject(
    areas.includes('stock') ? { ...prepareShape, changes } : { changes }
  );
}

export const saveSchema = z.strictObject({
  draft: z
    .uuid({ error: 'must be the draft id that prepare gave.' })
    .describe('The draft id that prepare gave.'),
  addLookAlikes: z
    .boolean()
    .optional()
    .describe(
      'true only after the person was told which patient numbers the new patients look like, and said to add them all the same.'
    ),
});

export const findMedicinesSchema = z.strictObject({
  query: text(60).min(2).describe('Any part of the name, 2 to 60 characters.'),
});
export const listDoctorsSchema = z.strictObject({});
export const listPricesSchema = z.strictObject({
  list: z.enum(['opd', 'ipd', 'lab']).describe('Lab tests are on the lab list.'),
});

const MAX_PROBLEMS = 10;
const MAX_KEY = 30;

/** Reads the arguments of a tool, or says in a few lines what is wrong with them. */
export function readArguments<Schema extends z.ZodType>(
  schema: Schema,
  args: unknown
): { data: z.output<Schema> } | { problems: string } {
  const parsed = schema.safeParse(args, {
    error: (issue) => {
      if (issue.code === 'unrecognized_keys') {
        // Of any length, and there may be thousands.
        const keys = issue.keys.filter(({ length }) => length <= MAX_KEY).slice(0, 5);
        return ['has a field this tool does not know', keys.join(', ')]
          .filter(Boolean)
          .join(': ');
      }
      return issue.input === undefined ? 'is missing.' : undefined;
    },
  });
  if (parsed.success) return { data: parsed.data };
  const { issues } = parsed.error;
  const problems = issues.slice(0, MAX_PROBLEMS).map(problemInWords);
  const more = issues.length - problems.length;
  if (more > 0) problems.push(`And ${more} more problems.`);
  return { problems: problems.join('\n') };
}

/** `Change 3, expiry: Enter the month and year, like 02/2027.` Never the value itself. */
function problemInWords({ path, message }: z.core.$ZodIssue): string {
  const [list, index, ...inChange] = path;
  const isInChange = list === 'changes' && typeof index === 'number';
  const field = (isInChange ? inChange : path).join('.');
  const where = [isInChange ? `Change ${index + 1}` : '', field].filter(Boolean);
  return `${where.join(', ') || 'The arguments'}: ${message}`;
}
