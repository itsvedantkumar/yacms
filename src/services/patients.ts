import { and, asc, eq, ilike, or, sql, type SQLWrapper } from 'drizzle-orm';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { clinicSettings, patients, patientUhidSeq } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { NotFoundError, ValidationError } from '@/domain/errors';
import { fillMessage, whatsAppUrl } from '@/domain/messages';
import { changedFields, logAudit } from './audit';
import { lockPatient } from './bills/locks';
import { getMessageSettings } from './settings';

export type Patient = typeof patients.$inferSelect;

/** An age as told by the patient, or the exact date of birth (`YYYY-MM-DD`). */
export type Birth = { years: number; months?: number } | { dob: string };

export type PatientDetails = {
  name: string;
  sex: Patient['sex'];
  phone?: string | null;
  address?: string | null;
  guardianName?: string | null;
};

const MAX_AGE_YEARS = 120;
const SEARCH_LIMIT = 20;
const ALIKE_YEARS = 2;
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;

export async function createPatient(
  db: Db,
  actor: Actor,
  input: PatientDetails & { birth: Birth }
): Promise<Patient> {
  assertCan(actor, 'patient.create');
  const values = { ...cleanDetails(input), ...birthColumns(input.birth) };
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select({
        prefix: clinicSettings.uhidPrefix,
        number: sql<string>`nextval(${patientUhidSeq.seqName!})::text`,
      })
      .from(clinicSettings);
    const uhid = `${next!.prefix}-${next!.number.padStart(6, '0')}`;
    const [row] = await tx
      .insert(patients)
      .values({ ...values, uhid, createdBy: actor.id })
      .returning();
    await logAudit(tx, actor, 'patient.create', 'patient', row!.id);
    return row!;
  });
}

/** Refuses what `createPatient` would refuse, without using up a patient number. */
export function checkPatient(input: PatientDetails & { birth: Birth }): void {
  cleanDetails(input);
  birthColumns(input.birth);
}

/**
 * Replaces all details. The birth date stays as it is when `birth` is left out. Bills and
 * receipts print the present name, so the log says which details were changed.
 */
export async function updatePatient(
  db: Db,
  actor: Actor,
  input: PatientDetails & { patientId: number; birth?: Birth }
): Promise<Patient> {
  assertCan(actor, 'patient.update');
  const values = {
    ...cleanDetails(input),
    ...(input.birth && birthColumns(input.birth)),
  };
  return db.transaction(async (tx) => {
    const patient = await lockPatient(tx, input.patientId);
    const fields = changedFields(patient, values);
    if (fields.length === 0) return patient;
    const [row] = await tx
      .update(patients)
      .set(values)
      .where(eq(patients.id, patient.id))
      .returning();
    await logAudit(tx, actor, 'patient.update', 'patient', patient.id, { fields });
    return row!;
  });
}

/** Only in the first 7 days, or everyone registered before would be offered a welcome. */
export function mayWelcome(
  actor: Actor,
  patient: Pick<Patient, 'phone' | 'welcomedAt' | 'createdAt'>
): boolean {
  return (
    can(actor, 'patient.create') &&
    patient.phone !== null &&
    patient.welcomedAt === null &&
    Date.now() - patient.createdAt.getTime() <= NEW_FOR_MS
  );
}

/**
 * The address that opens WhatsApp with the welcome message. Someone still has to send it
 * there, so it can be asked for again; the patient keeps the time of the first.
 */
export async function markWelcomed(
  db: Db,
  actor: Actor,
  patientId: number
): Promise<{ whatsappUrl: string }> {
  assertCan(actor, 'patient.create');
  return db.transaction(async (tx) => {
    const { id, name, uhid, phone, welcomedAt } = await lockPatient(tx, patientId);
    if (!phone) throw new ValidationError('This patient has no phone number.');
    const clinic = await getMessageSettings(tx);
    if (!welcomedAt) {
      await tx
        .update(patients)
        .set({ welcomedAt: new Date() })
        .where(eq(patients.id, id));
    }
    await logAudit(tx, actor, 'patient.welcome', 'patient', id);
    const text = fillMessage(clinic.welcomeMessage, {
      ...{ clinic: clinic.clinicName, phone: clinic.phone },
      ...{ name, patient_id: uhid },
    });
    return { whatsappUrl: whatsAppUrl(phone, text) };
  });
}

export async function getPatient(
  db: Db,
  actor: Actor,
  patientId: number
): Promise<Patient> {
  assertCan(actor, 'patient.read');
  const [row] = await db.select().from(patients).where(eq(patients.id, patientId));
  if (!row) throw new NotFoundError('Patient not found.');
  return row;
}

/** `31` and `000031` are both ABC-000031. */
const hasDigits = (digits: string) =>
  sql`ltrim(substring(${patients.uhid} from '[0-9]+$'), '0') = ${digits.replace(/^0+/, '')}`;
const hasUhid = (typed: string) => sql`lower(${patients.uhid}) = lower(${typed})`;

/** The one patient with this number: all of it, or its digits alone. */
export async function findPatientByNumber(
  db: Db,
  actor: Actor,
  typed: string
): Promise<Pick<Patient, 'id' | 'uhid' | 'name'> | null> {
  assertCan(actor, 'patient.read');
  const [found] = await db
    .select({ id: patients.id, uhid: patients.uhid, name: patients.name })
    .from(patients)
    .where(/^\d+$/.test(typed) ? hasDigits(typed) : hasUhid(typed));
  return found ?? null;
}

/** By phone, patient ID or part of the name; the first 20 by name. */
export async function searchPatients(
  db: Db,
  actor: Actor,
  q: string
): Promise<Patient[]> {
  assertCan(actor, 'patient.read');
  const text = q.trim();
  if (text.length < 2 || text.length > 60) return [];

  const match = /^\d+$/.test(text)
    ? or(ilike(patients.phone, `${text}%`), hasDigits(text))
    : or(ilike(patients.name, `%${text.replace(/[\\%_]/g, '\\$&')}%`), hasUhid(text));
  return db
    .select()
    .from(patients)
    .where(match)
    .orderBy(asc(patients.name), asc(patients.id))
    .limit(SEARCH_LIMIT);
}

/**
 * Who a new patient may already be: anyone with the same phone number, or with the same
 * name (whatever the capitals and spaces), the same sex and an age within two years.
 */
export async function findDuplicates(
  db: Db,
  actor: Actor,
  input: PatientDetails & { birth: Birth }
): Promise<Patient[]> {
  assertCan(actor, 'patient.read');
  const { name, sex, phone } = cleanDetails(input);
  const { dob } = birthColumns(input.birth);
  const plain = (text: SQLWrapper | string) =>
    sql`lower(regexp_replace(${text}, '\\s', '', 'g'))`;
  const age = (born: SQLWrapper | string) =>
    sql`extract(year from age(${istDate()}::date, ${born}::date))`;
  const hasPhone = sql`coalesce(${patients.phone} = ${phone}, false)`;
  return db
    .select()
    .from(patients)
    .where(
      or(
        hasPhone,
        and(
          eq(patients.sex, sex),
          sql`${plain(patients.name)} = ${plain(name)}`,
          sql`abs(${age(patients.dob)} - ${age(dob)}) <= ${ALIKE_YEARS}`
        )
      )
    )
    .orderBy(sql`${hasPhone} desc`, asc(patients.name), asc(patients.id))
    .limit(SEARCH_LIMIT);
}

function cleanDetails(input: PatientDetails) {
  const name = input.name.trim();
  if (!name) throw new ValidationError("Enter the patient's name.", 'name');
  const phone = input.phone?.trim() || null;
  if (phone && !/^[6-9]\d{9}$/.test(phone)) {
    throw new ValidationError(
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9, or leave it empty.',
      'phone'
    );
  }
  return {
    name,
    sex: input.sex,
    phone,
    address: input.address?.trim() || null,
    guardianName: input.guardianName?.trim() || null,
  };
}

function birthColumns(birth: Birth): { dob: string; dobEstimated: boolean } {
  const today = istDate();
  if ('dob' in birth) {
    const oldest = monthsBefore(today, (MAX_AGE_YEARS + 1) * 12);
    if (!isCalendarDay(birth.dob) || birth.dob > today || birth.dob <= oldest) {
      throw new ValidationError('Enter a correct date of birth.', 'dob');
    }
    return { dob: birth.dob, dobEstimated: false };
  }
  const { years, months = 0 } = birth;
  if (!isWholeBetween(years, 0, MAX_AGE_YEARS) || !isWholeBetween(months, 0, 11)) {
    throw new ValidationError(
      'Enter the age in years (0 to 120) and months (0 to 11).',
      'age'
    );
  }
  return { dob: monthsBefore(today, years * 12 + months), dobEstimated: true };
}

function isWholeBetween(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function isCalendarDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  // JavaScript turns 30 February into 2 March, so compare after the round trip.
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

/** The same day of an earlier month, or that month's last day if it is shorter. */
function monthsBefore(isoDate: string, months: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() - months, 1);
  const lastDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)
  ).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}
