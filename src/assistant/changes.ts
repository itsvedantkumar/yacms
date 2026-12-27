import { z } from 'zod';
import { ValidationError } from '@/domain/errors';
import { rupeesSchema } from '@/domain/form-schemas';
import { MEDICINE_UNITS, parseExpiry, parseMfgMonth } from '@/domain/stock';
import { CHANGES_PER_DRAFT, PATIENTS_PER_DRAFT } from '@/services/assistant-links';
import type { LinkArea } from './areas';

/*
 * The arguments of the tools. The rules of the clinic are in the services; here is only
 * what has to hold before a service can be asked. The descriptions reach the assistant.
 */

/** The largest `integer` of the database, which answers a larger one with an error. */
const MAX_ID = 2_147_483_647;
/** Ten lakh rupees, as on the price list screen. */
const MAX_PRICE_PAISE = 100_000_000;

const idOf = (what: string) => z.int().min(1).max(MAX_ID).describe(`Id of ${what}.`);

/**
 * On one line, so that no text can add a line of its own to the summary. The database
 * takes neither control characters nor half of a surrogate pair.
 */
const text = (max: number) =>
  z
    .string()
    .overwrite((typed) => typed.replace(/\s+/g, ' ').trim())
    .max(max)
    .refine((typed) => !/[\p{Cc}\p{Cs}]/u.test(typed), 'must be plain text.');
const filledText = (max: number) => text(max).min(1);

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
const rupees = z
  .union([z.number(), z.string().max(20)], {
    error: 'must be an amount in rupees, such as 125.50.',
  })
  .transform(String)
  .pipe(rupeesSchema);

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:MM, 24 hours.');
const patientsPerSitting = z
  .int()
  .min(1)
  .max(500)
  .describe('Most patients booked in one sitting.');

/** As the database counts them: 0 is Sunday. */
export const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

const medicineFields = {
  manufacturer: text(100).optional().describe('As printed.'),
  unit: z
    .enum(MEDICINE_UNITS)
    .optional()
    .describe('What stock is counted in. A new medicine: tablet.'),
  gstPercent: z
    .number()
    .min(0)
    .max(100)
    .multipleOf(0.01)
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
        name: filledText(100).describe(NAME_WITH_STRENGTH),
        ...medicineFields,
      })
      .optional()
      .describe('Instead of medicineId, for a medicine that is not on the list.'),
    batchNo: filledText(40).describe('Batch number exactly as printed.'),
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
    name: filledText(100).optional().describe(NAME_WITH_STRENGTH),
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
    name: filledText(100).optional().describe('Name of the doctor.'),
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
            .array(z.enum(WEEKDAYS))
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
    name: filledText(100).optional().describe('What the price is for.'),
    price: rupees
      .refine((paise) => paise > 0 && paise <= MAX_PRICE_PAISE, {
        error: 'must be from ₹0.01 to ₹10,00,000.',
      })
      .optional()
      .describe('In rupees.'),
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
    name: filledText(100).describe('Full name of the patient.'),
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
    guardianName: text(100).optional().describe('Name of a parent, spouse or guardian.'),
  })
  .refine(
    ({ dob, ageYears, ageMonths }) =>
      dob === undefined
        ? ageYears !== undefined
        : ageYears === undefined && ageMonths === undefined,
    'give either dob or ageYears, and not both.'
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
};

const CHANGE_TYPES = Object.keys(CHANGES) as ChangeType[];

const prepareShape = {
  supplier: text(100).optional().describe('Who the stock came from, if it is written.'),
  changes: z
    .array(
      z.discriminatedUnion(
        'type',
        [stockChange, medicineChange, doctorChange, priceChange, patientChange],
        { error: `must be one of ${CHANGE_TYPES.join(', ')}.` }
      )
    )
    .min(1)
    .max(CHANGES_PER_DRAFT),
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
    .describe('All changes that belong together, saved together or not at all.');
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
