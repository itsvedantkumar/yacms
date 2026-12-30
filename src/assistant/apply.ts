import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  doctors,
  doctorSittings,
  medicineBatches,
  medicines,
  services,
} from '@/db/schema';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/errors';
import { formatINR } from '@/domain/money';
import { WEEKDAYS } from '@/domain/sittings';
import { countUnits, formatExpiry, type MedicineUnit, unitWord } from '@/domain/stock';
import {
  createService,
  type Service,
  type ServiceDept,
  updateService,
} from '@/services/catalog';
import {
  addSittings,
  createDoctor,
  type DoctorDetails,
  removeSitting,
  type Sitting,
  updateDoctor,
  updateSitting,
} from '@/services/doctors';
import { createPatient } from '@/services/patients';
import {
  type AddedStock,
  type Medicine,
  type MedicineInput,
  receiveStock,
  saveMedicine,
} from '@/services/stock';
import {
  type Change,
  type ChangeOf,
  type ChangeType,
  dayWord,
  type DraftContent,
} from './changes';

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

/** What became of one medicine, doctor or price. */
export type Done = {
  position: number;
  id: number;
  name: string;
  isNew: boolean;
  /** What is new, or each field that changes as `old → new`. Empty when nothing does. */
  words: string;
};
export type StockDone = {
  position: number;
  /** The name with the manufacturer. */
  name: string;
  /** Set on the change that also puts the medicine on the list. */
  newMedicine: string | null;
  /** More of a batch that was there before. */
  isKnownBatch: boolean;
  added: AddedStock;
};
export type Applied = {
  stock: StockDone[];
  medicines: Done[];
  doctors: Done[];
  prices: Done[];
  patients: { position: number; patientNo: string }[];
};

/**
 * Makes the changes through the services, which check the person's rights and the rules of
 * the clinic. Runs in the caller's transaction: all of them or none. New patients come
 * last, because their numbers are not given back when the transaction fails; `prepare`,
 * which always rolls back, must leave them out.
 */
export async function applyChanges(
  tx: Db,
  actor: Actor,
  {
    draftId,
    supplier,
    changes,
  }: { draftId: string; supplier?: string; changes: Numbered[] }
): Promise<Applied> {
  const applied: Applied = {
    ...{ stock: [], medicines: [], doctors: [], prices: [], patients: [] },
  };
  await lockRecords(tx, changes);
  const newMedicines: NewMedicines = new Map();
  for (const { position, change } of ofType(changes, 'medicine')) {
    const what = change.name ?? `medicine ${change.id}`;
    const done = await forChange(position, what, () =>
      changeMedicine(tx, actor, change, position, newMedicines)
    );
    applied.medicines.push({ position, ...done });
  }
  const stockChanges = ofType(changes, 'stock');
  if (stockChanges.length > 0) {
    const delivery = { draftId, supplier, changes: stockChanges, newMedicines };
    applied.stock = await addStock(tx, actor, delivery);
  }
  for (const { position, change } of ofType(changes, 'doctor')) {
    const what = change.name ?? `doctor ${change.id}`;
    const done = await forChange(position, what, () => changeDoctor(tx, actor, change));
    applied.doctors.push({ position, ...done });
  }
  for (const { position, change } of ofType(changes, 'price')) {
    const what = change.name ?? `price ${change.id}`;
    const done = await forChange(position, what, () => changePrice(tx, actor, change));
    applied.prices.push({ position, ...done });
  }
  for (const { position, change } of ofType(changes, 'patient')) {
    const { uhid } = await forChange(position, change.name, () =>
      createPatient(tx, actor, patientInput(change))
    );
    applied.patients.push({ position, patientNo: uhid });
  }
  return applied;
}

/**
 * All records to be changed, by id, before any of them is: two links that change the same
 * ones in another order would otherwise wait for each other.
 */
async function lockRecords(tx: Db, changes: Numbered[]): Promise<void> {
  const locked = [
    [medicines, 'medicine'],
    [doctors, 'doctor'],
    [services, 'price'],
  ] as const;
  for (const [table, type] of locked) {
    const ids = ofType(changes, type).flatMap(({ change }) => change.id ?? []);
    if (ids.length === 0) continue;
    await tx
      .select({ id: table.id })
      .from(table)
      .where(inArray(table.id, ids))
      .orderBy(table.id)
      .for('no key update');
  }
}

/** `GST 5% → 12%` for each of the facts that differs. */
function differences(
  before: Record<string, string>,
  after: Record<string, string>
): string[] {
  return Object.keys(before)
    .filter((label) => before[label] !== after[label])
    .map((label) => `${label} ${before[label]} → ${after[label]}`);
}

const allFacts = (facts: Record<string, string>) =>
  Object.entries(facts).map(([label, value]) => `${label} ${value}`);

/** Without what was not given, so that it can be laid over the present row. */
function given<Values extends object>(values: Values): Partial<Values> {
  const entries = Object.entries(values).filter(([, value]) => value !== undefined);
  return Object.fromEntries(entries) as Partial<Values>;
}

// Medicines and stock

type MedicineRow = Omit<Medicine, 'id'>;
/** Those this draft puts on the list, by `medicineKey`. */
type NewMedicines = Map<string, { id: number; position: number; row: MedicineRow }>;

/** What makes two medicines the same for `saveMedicine`. */
const medicineKey = ({ name, manufacturer }: { name: string; manufacturer?: string }) =>
  JSON.stringify([name.toLowerCase(), (manufacturer ?? '').toLowerCase()]);

const medicineName = ({ name, manufacturer }: MedicineRow) =>
  manufacturer ? `${name} (${manufacturer})` : name;

/** All that is said about it beside its name. */
const detailFacts = (row: MedicineRow) => ({
  'counted in': unitWord(2, row.unit),
  GST: `${row.gstRateBp / 100}%`,
  HSN: row.hsn,
  'Schedule H1': row.scheduleH1 ? 'yes' : 'no',
  'running low at': String(row.reorderLevel),
});

const medicineFacts = (row: MedicineRow) => ({
  name: row.name,
  manufacturer: row.manufacturer ?? 'not given',
  ...detailFacts(row),
});

type MedicineDetails = Omit<ChangeOf<'medicine'>, 'type' | 'id'>;

function medicineValues(details: MedicineDetails): Partial<MedicineRow> {
  const { name, manufacturer, unit, gstPercent, hsn, scheduleH1, runningLowAt } = details;
  return given({
    ...{ name, unit, hsn, scheduleH1, reorderLevel: runningLowAt },
    manufacturer: manufacturer === undefined ? undefined : manufacturer || null,
    gstRateBp: gstPercent === undefined ? undefined : gstPercent * 100,
  });
}

const medicineInput = (row: MedicineRow): MedicineInput => ({
  ...row,
  manufacturer: row.manufacturer ?? undefined,
  unit: row.unit as MedicineUnit,
});

async function addMedicine(
  tx: Db,
  actor: Actor,
  details: MedicineDetails & { name: string },
  position: number,
  newMedicines: NewMedicines
): Promise<{ id: number; row: MedicineRow }> {
  const row: MedicineRow = {
    ...{ manufacturer: null, unit: 'tablet', gstRateBp: 500, hsn: '3004' },
    ...{ scheduleH1: false, reorderLevel: 0, isActive: true },
    ...medicineValues(details),
    name: details.name,
  };
  const { medicineId: id } = await saveMedicine(tx, actor, medicineInput(row));
  newMedicines.set(medicineKey(details), { id, position, row });
  return { id, row };
}

async function changeMedicine(
  tx: Db,
  actor: Actor,
  change: ChangeOf<'medicine'>,
  position: number,
  newMedicines: NewMedicines
): Promise<Omit<Done, 'position'>> {
  const { id } = change;
  if (id === undefined) {
    const named = { ...change, name: change.name! };
    const added = await addMedicine(tx, actor, named, position, newMedicines);
    const words = ['no stock yet', ...allFacts(detailFacts(added.row))].join(', ');
    return { id: added.id, name: medicineName(added.row), isNew: true, words };
  }
  const [present] = await tx
    .select()
    .from(medicines)
    .where(eq(medicines.id, id))
    .for('no key update');
  if (!present) throw new NotFoundError('Medicine not found.');
  const { id: medicineId, ...before } = present;
  const after = { ...before, ...medicineValues(change) };
  const changed = differences(medicineFacts(before), medicineFacts(after));
  if (changed.length > 0) {
    await saveMedicine(tx, actor, { ...medicineInput(after), medicineId });
  }
  const words = changed.join(', ');
  return { id, name: medicineName(before) + goneFrom(before), isNew: false, words };
}

/** Of a record that was taken off its list, which only the app can undo. */
const goneFrom = ({ isActive }: { isActive: boolean }) =>
  isActive ? '' : ' [no longer on the list]';

/** All stock changes are one delivery, whose request id is the draft. */
async function addStock(
  tx: Db,
  actor: Actor,
  {
    draftId,
    supplier,
    changes,
    newMedicines,
  }: {
    draftId: string;
    supplier?: string;
    changes: Numbered<'stock'>[];
    newMedicines: NewMedicines;
  }
): Promise<StockDone[]> {
  const idsGiven = changes.flatMap(({ change }) => change.medicineId ?? []);
  const listed = new Map(
    (await tx.select().from(medicines).where(inArray(medicines.id, idsGiven))).map(
      ({ id, ...row }) => [id, row]
    )
  );
  const rows: {
    position: number;
    name: string;
    medicineId: number;
    newMedicine: string | null;
  }[] = [];
  for (const { position, change } of changes) {
    const { medicineId, newMedicine } = change;
    const what = newMedicine?.name ?? `medicine ${medicineId}`;
    const found = await forChange(position, what, async () => {
      if (newMedicine) {
        const known = newMedicines.get(medicineKey(newMedicine));
        if (known) {
          assertSameDetails(known, medicineValues(newMedicine));
          const name = `${medicineName(known.row)}, new in change ${known.position}`;
          return { medicineId: known.id, name, newMedicine: null };
        }
        const made = await addMedicine(tx, actor, newMedicine, position, newMedicines);
        const words = allFacts(detailFacts(made.row)).join(', ');
        return { medicineId: made.id, name: medicineName(made.row), newMedicine: words };
      }
      const row = listed.get(medicineId!);
      if (!row) throw new NotFoundError('Medicine not found.');
      const name = medicineName(row) + goneFrom(row);
      return { medicineId: medicineId!, name, newMedicine: null };
    });
    rows.push({ position, ...found });
  }

  const added = await receiveStock(tx, actor, {
    requestId: draftId,
    supplier,
    rows: changes.map(({ change }, index) => ({
      medicineId: rows[index]!.medicineId,
      batchNo: change.batchNo,
      mfgDate: change.manufactured ?? null,
      expiry: change.expiry,
      packSize: change.packSize,
      packMrpPaise: change.packMrp,
      packs: change.packs,
    })),
  }).catch((error: unknown) => {
    if (!isRefusal(error)) throw error;
    const field = error instanceof ValidationError ? (error.field ?? '') : '';
    const row = rows[Number(/^rows\.(\d+)\./.exec(field)?.[1])];
    const where = row ? `Change ${row.position} (${row.name}): ` : '';
    throw new ChangeRefused(where + error.message);
  });
  // Asked once their rows are locked, so that no delivery can come in between. What this
  // transaction made itself has its start as the time, which is `now()`.
  const madeBefore = await tx
    .select({ id: medicineBatches.id })
    .from(medicineBatches)
    .where(
      and(
        inArray(
          medicineBatches.id,
          added.map(({ batchId }) => batchId)
        ),
        ne(medicineBatches.createdAt, sql`now()`)
      )
    );
  const known = new Set(madeBefore.map(({ id }) => id));
  return rows.map(({ position, name, newMedicine }, index) => ({
    ...{ position, name, newMedicine, added: added[index]! },
    isKnownBatch: known.has(added[index]!.batchId),
  }));
}

/** Two batches of one new medicine make it once, so they cannot describe it differently. */
function assertSameDetails(
  { row, position }: { row: MedicineRow; position: number },
  details: Partial<MedicineRow>
): void {
  if (differences(detailFacts(row), detailFacts({ ...row, ...details })).length > 0) {
    throw new ValidationError(
      `Change ${position} adds the same new medicine with other details. Give both the same.`
    );
  }
}

// Doctors

type Hours = Pick<Sitting, 'startTime' | 'endTime' | 'maxPatients'>;

/** The database gives seconds, which the services compare as text. */
const hoursOf = ({ startTime, endTime, maxPatients }: Hours): Hours => ({
  startTime: startTime.slice(0, 5),
  endTime: endTime.slice(0, 5),
  maxPatients,
});
const hoursFacts = ({ startTime, endTime, maxPatients }: Hours) => ({
  hours: `${startTime} to ${endTime}`,
  'most patients': String(maxPatients),
});

/** Without the name, and never with the share. */
const doctorFacts = (row: DoctorDetails) => ({
  speciality: row.speciality,
  qualification: row.qualification ?? 'not given',
  'registration number': row.registrationNo ?? 'not given',
  'new visit fee': formatINR(row.newFeePaise),
  'follow-up fee': formatINR(row.followUpFeePaise),
  'follow-up within': `${row.followUpDays} ${row.followUpDays === 1 ? 'day' : 'days'}`,
});

function doctorValues(change: ChangeOf<'doctor'>): Partial<DoctorDetails> {
  const { name, speciality, qualification, registrationNo, followUpDays } = change;
  return given({
    ...{ name, speciality, followUpDays },
    qualification: qualification === undefined ? undefined : qualification || null,
    registrationNo: registrationNo === undefined ? undefined : registrationNo || null,
    newFeePaise: change.newFee,
    followUpFeePaise: change.followUpFee,
  });
}

async function changeDoctor(
  tx: Db,
  actor: Actor,
  change: ChangeOf<'doctor'>
): Promise<Omit<Done, 'position'>> {
  const values = doctorValues(change);
  if (change.id === undefined) {
    const details: DoctorDetails = {
      ...{ qualification: null, registrationNo: null },
      ...{ followUpFeePaise: 0, followUpDays: 7 },
      ...values,
      ...{ name: change.name!, speciality: change.speciality! },
      newFeePaise: change.newFee!,
      // Set by the owner in the app; the link neither sets nor shows it.
      shareBp: 0,
    };
    const id = await createDoctor(tx, actor, details);
    const added = await addNewSittings(tx, actor, id, change);
    const words = [
      ...allFacts(doctorFacts(details)),
      ...added,
      'share 0% until the owner sets it in the app',
    ].join(', ');
    return { id, name: details.name, isNew: true, words };
  }

  const { id } = change;
  const [present] = await tx
    .select()
    .from(doctors)
    .where(eq(doctors.id, id))
    .for('no key update');
  if (!present) throw new NotFoundError('Doctor not found.');
  // `updateDoctor` writes whatever it is given, so without the rest of the row.
  const before: DoctorDetails = {
    name: present.name,
    speciality: present.speciality,
    qualification: present.qualification,
    registrationNo: present.registrationNo,
    newFeePaise: present.newFeePaise,
    followUpFeePaise: present.followUpFeePaise,
    followUpDays: present.followUpDays,
    shareBp: present.shareBp,
  };
  const after = { ...before, ...values };
  const changed = differences(
    { name: before.name, ...doctorFacts(before) },
    { name: after.name, ...doctorFacts(after) }
  );
  if (changed.length > 0) await updateDoctor(tx, actor, { ...after, doctorId: id });
  const sittings = [
    ...(await changeSittings(tx, actor, id, change)),
    ...(await addNewSittings(tx, actor, id, change)),
  ];
  const words = [...changed, ...sittings].join(', ');
  return { id, name: present.name + goneFrom(present), isNew: false, words };
}

/** Removes first, so that others can take the hours. Returns what it did, in words. */
async function changeSittings(
  tx: Db,
  actor: Actor,
  doctorId: number,
  change: ChangeOf<'doctor'>
): Promise<string[]> {
  const { changeSittings: toChange = [], removeSittings: toRemove = [] } = change;
  if (toChange.length + toRemove.length === 0) return [];
  const rows = await tx
    .select()
    .from(doctorSittings)
    .where(and(eq(doctorSittings.doctorId, doctorId), eq(doctorSittings.isActive, true)));
  const present = new Map(
    rows.map((row) => {
      const { long: day } = WEEKDAYS.find(({ value }) => value === row.weekday)!;
      return [row.id, { day, hours: hoursOf(row) }];
    })
  );
  const sittingOf = (sittingId: number) => {
    const sitting = present.get(sittingId);
    if (sitting) return sitting;
    throw new ValidationError(`Sitting ${sittingId} is not one of this doctor's.`);
  };
  const words: string[] = [];
  for (const sittingId of toRemove) {
    const { day, hours } = sittingOf(sittingId);
    await removeSitting(tx, actor, { sittingId });
    present.delete(sittingId);
    words.push(`REMOVES the sitting on ${day}, ${hoursFacts(hours).hours}`);
  }
  for (const { sittingId, start, end, maxPatients } of toChange) {
    const { day, hours } = sittingOf(sittingId);
    const after = {
      ...hours,
      ...given({ startTime: start, endTime: end, maxPatients }),
    };
    const changed = differences(hoursFacts(hours), hoursFacts(after));
    if (changed.length === 0) continue;
    await updateSitting(tx, actor, { sittingId, ...after });
    present.set(sittingId, { day, hours: after });
    words.push(`sitting on ${day}: ${changed.join(', ')}`);
  }
  return words;
}

async function addNewSittings(
  tx: Db,
  actor: Actor,
  doctorId: number,
  { addSittings: toAdd = [] }: ChangeOf<'doctor'>
): Promise<string[]> {
  const words: string[] = [];
  for (const { days, start, end, maxPatients } of toAdd) {
    const hours = { startTime: start, endTime: end, maxPatients };
    const chosen = days.map((day) => WEEKDAYS.find((entry) => dayWord(entry) === day)!);
    const weekdays = chosen.map(({ value }) => value);
    await addSittings(tx, actor, { doctorId, weekdays, ...hours });
    const facts = hoursFacts(hours);
    words.push(
      `NEW sitting on ${chosen.map(({ long }) => long).join(', ')}, ${facts.hours}, at most ${maxPatients} patients`
    );
  }
  return words;
}

// Price lists

const LIST_NAMES: Record<ServiceDept, string> = { opd: 'OPD', ipd: 'IPD', lab: 'lab' };
const priceFacts = ({ name, pricePaise }: Pick<Service, 'name' | 'pricePaise'>) => ({
  name,
  price: formatINR(pricePaise),
});

async function changePrice(
  tx: Db,
  actor: Actor,
  { id, list, name, price: pricePaise }: ChangeOf<'price'>
): Promise<Omit<Done, 'position'>> {
  if (id === undefined) {
    const line = { name: name!, pricePaise: pricePaise! };
    const serviceId = await createService(tx, actor, { ...line, dept: list! });
    return {
      ...{ id: serviceId, name: `${name} (${LIST_NAMES[list!]} list)`, isNew: true },
      words: `price ${priceFacts(line).price}`,
    };
  }
  const [present] = await tx
    .select()
    .from(services)
    .where(eq(services.id, id))
    .for('no key update');
  if (!present) throw new NotFoundError('This item is not on the price list.');
  const before = { name: present.name, pricePaise: present.pricePaise };
  const after = { ...before, ...given({ name, pricePaise }) };
  const changed = differences(priceFacts(before), priceFacts(after));
  if (changed.length > 0) await updateService(tx, actor, { serviceId: id, ...after });
  return {
    ...{ id, isNew: false, words: changed.join(', ') },
    name: `${present.name} (${LIST_NAMES[present.dept]} list)${goneFrom(present)}`,
  };
}

// New patients

/** As `createPatient`, `checkPatient` and `findDuplicates` take it. */
export function patientInput(change: ChangeOf<'patient'>) {
  const { name, sex, phone, address, guardianName, dob, ageYears, ageMonths } = change;
  const birth = dob === undefined ? { years: ageYears!, months: ageMonths } : { dob };
  return { name, sex, phone, address, guardianName, birth };
}

export const count = (number: number, word: string) =>
  `${number} ${word}${number === 1 ? '' : 's'}`;

/** Look-alikes by number only: the reason would tell more about that person. */
function patientLine(change: ChangeOf<'patient'>, lookAlikes: string[]): string {
  const { name, sex, dob, ageYears, ageMonths, phone, address, guardianName } = change;
  const age = [
    count(ageYears ?? 0, 'year'),
    ageMonths ? count(ageMonths, 'month') : [],
  ].flat();
  const facts = [
    ...[`NEW ${name}`, sex, dob === undefined ? age.join(' ') : `born ${dob}`],
    phone ? `phone ${phone}` : 'no phone number',
    ...(address ? [`address ${address}`] : []),
    ...(guardianName ? [`guardian ${guardianName}`] : []),
  ].join(', ');
  if (lookAlikes.length === 0) return facts;
  return `${facts}. Looks like a patient already registered: ${lookAlikes.join(', ')}. Adding this one makes a second record.`;
}

// The summary

const NOT_SAVED_YET =
  'Nothing is saved yet. Show all of this to the person and ask: "Save this?"';

/** A prescription with the patient the app has under the number that was given. */
export type FoundPrescription = {
  position: number;
  patientId: number;
  patientNo: string;
  /** For the summary only, which is the one place a link is told it. */
  patientName: string;
  writtenOn: string;
  photos: string[];
};

/** What `prepare` answers, from what a trial run of `applyChanges` did. */
export function describeChanges(
  { supplier, changes, billPhotos }: DraftContent,
  applied: Applied,
  lookAlikes: ReadonlyMap<number, string[]>,
  prescriptions: FoundPrescription[]
): string {
  const doneLine = ({ position, name, isNew, words }: Done) =>
    `${position}. ${isNew ? 'NEW ' : ''}${name}: ${words}`;
  const all = numbered(changes);
  const stockByPosition = new Map(applied.stock.map((done) => [done.position, done]));
  const blocks: [string, string[]][] = [
    [
      supplier ? `Stock from ${supplier}` : 'Stock',
      [
        ...ofType(all, 'stock').map(
          ({ position, change }) =>
            `${position}. ${stockLine(change, stockByPosition.get(position)!)}`
        ),
        ...(billPhotos
          ? [
              `Photos of the supplier's bill, kept with this delivery: ${billPhotos.length}`,
            ]
          : []),
      ],
    ],
    ['Medicines', applied.medicines.map(doneLine)],
    ['Doctors', applied.doctors.map(doneLine)],
    ['Price lists', applied.prices.map(doneLine)],
    [
      'New patients',
      ofType(all, 'patient').map(
        ({ position, change }) =>
          `${position}. ${patientLine(change, lookAlikes.get(position) ?? [])}`
      ),
    ],
    [
      'Prescription photos',
      prescriptions.map(
        ({ position, patientNo, patientName, writtenOn, photos }) =>
          `${position}. ${patientNo}, ${patientName}: prescription dated ${writtenOn}, ${count(photos.length, 'photo')}. Check that this is the right patient.`
      ),
    ],
  ];
  return [
    NOT_SAVED_YET,
    ...blocks
      .filter(([, lines]) => lines.length > 0)
      .map(([title, lines]) => [title, ...lines].join('\n')),
  ].join('\n\n');
}

function stockLine(
  { manufactured, expiry, packs, packSize, packMrp }: ChangeOf<'stock'>,
  { name, newMedicine, isKnownBatch, added }: StockDone
): string {
  const facts = [
    `batch ${added.batchNo}`,
    ...(manufactured ? [`made ${formatExpiry(manufactured)}`] : []),
    `expires ${formatExpiry(expiry)}`,
    `${count(packs, 'pack')} of ${packSize} = ${countUnits(added.units, added.unit)}`,
    `MRP ${formatINR(packMrp)} a pack`,
    ...(isKnownBatch ? ['adds to the batch already in stock'] : []),
  ].join(', ');
  return newMedicine === null
    ? `${name}: ${facts}`
    : `NEW ${name}: ${facts}. New on the list: ${newMedicine}`;
}
