import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Actor, Role } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  admissions,
  appointments,
  clinicSettings,
  doctors,
  doctorSittings,
  medicineBatches,
  medicines,
  patients,
  photos,
  services,
  users,
} from '@/db/schema';
import { istDate } from '@/domain/dates';

/**
 * Builders for database tests. Each inserts one row with sensible values, takes
 * any column as an override, and returns the row.
 */

let counter = 0;
const next = () => ++counter;

type Values<T, Required extends keyof T = never> = Partial<T> & Pick<T, Required>;

export async function makeUser(
  db: Db,
  values: Values<typeof users.$inferInsert, 'role'>
) {
  const n = next();
  const [row] = await db
    .insert(users)
    .values({
      username: `user${n}`,
      fullName: `User ${n}`,
      // Not a real hash: this user cannot sign in.
      passwordHash: 'x',
      mustChangePassword: false,
      ...values,
    })
    .returning();
  return row!;
}

/** A new user of this role, as the `actor` that services take. */
export async function makeActor(db: Db, role: Role): Promise<Actor> {
  const user = await makeUser(db, { role });
  return { id: user.id, role: user.role, name: user.fullName };
}

/** New visit Rs 500, follow-up Rs 200, 70% share. */
export async function makeDoctor(
  db: Db,
  values: Values<typeof doctors.$inferInsert> = {}
) {
  const n = next();
  const [row] = await db
    .insert(doctors)
    .values({
      name: `Dr Test ${n}`,
      speciality: 'General Medicine',
      newFeePaise: 50_000,
      followUpFeePaise: 20_000,
      shareBp: 7000,
      sortOrder: n,
      ...values,
    })
    .returning();
  return row!;
}

/** On today's weekday unless told otherwise. */
export async function makeSitting(
  db: Db,
  values: Values<typeof doctorSittings.$inferInsert, 'doctorId'>
) {
  const [row] = await db
    .insert(doctorSittings)
    .values({
      weekday: new Date(istDate()).getUTCDay(),
      startTime: '10:00',
      endTime: '13:00',
      maxPatients: 20,
      ...values,
    })
    .returning();
  return row!;
}

export async function makePatient(
  db: Db,
  values: Values<typeof patients.$inferInsert, 'createdBy'>
) {
  const n = next();
  const [row] = await db
    .insert(patients)
    .values({
      uhid: `TEST-${String(n).padStart(6, '0')}`,
      name: `Patient ${n}`,
      sex: 'female',
      dob: '1990-01-01',
      dobEstimated: true,
      ...values,
    })
    .returning();
  return row!;
}

export async function makeAppointment(
  db: Db,
  values: Values<
    typeof appointments.$inferInsert,
    'createdBy' | 'patientId' | 'doctorId' | 'sittingId'
  >
) {
  const [row] = await db
    .insert(appointments)
    .values({
      date: istDate(),
      tokenNo: next(),
      visitType: 'new',
      status: 'booked',
      ...values,
    })
    .returning();
  return row!;
}

/** Rs 100, from the OPD price list. */
export async function makeService(
  db: Db,
  values: Values<typeof services.$inferInsert> = {}
) {
  const [row] = await db
    .insert(services)
    .values({ name: `Service ${next()}`, dept: 'opd', pricePaise: 10_000, ...values })
    .returning();
  return row!;
}

export async function makeMedicine(
  db: Db,
  values: Values<typeof medicines.$inferInsert> = {}
) {
  const [row] = await db
    .insert(medicines)
    .values({ name: `Medicine ${next()}`, manufacturer: 'Test Pharma', ...values })
    .returning();
  return row!;
}

/** 100 units in packs of 10 at Rs 100 a pack. */
export async function makeBatch(
  db: Db,
  values: Values<typeof medicineBatches.$inferInsert, 'createdBy' | 'medicineId'>
) {
  const [row] = await db
    .insert(medicineBatches)
    .values({
      batchNo: `B${next()}`,
      mfgDate: '2024-01-01',
      expiry: '2099-12-31',
      packSize: 10,
      packMrpPaise: 10_000,
      qtyOnHand: 100,
      receivedOn: istDate(),
      ...values,
    })
    .returning();
  return row!;
}

export async function makeAdmission(
  db: Db,
  values: Values<typeof admissions.$inferInsert, 'createdBy' | 'patientId' | 'doctorId'>
) {
  const [row] = await db
    .insert(admissions)
    .values({ ipNo: `TEST/${next()}`, status: 'admitted', ...values })
    .returning();
  return row!;
}

/**
 * A kept photo of its kind from `scripts/demo/photos`: a supplier's bill needs a
 * `deliveryId`, a prescription a `patientId` and `writtenOn`.
 */
export async function makePhoto(
  db: Db,
  values: Values<typeof photos.$inferInsert, 'createdBy'> & {
    kind: NonNullable<typeof photos.$inferInsert.kind>;
  }
) {
  const file = { supplier_bill: 'supplier-bill', prescription: 'prescription' };
  const content = await readFile(`scripts/demo/photos/${file[values.kind]}.webp`);
  const [row] = await db
    .insert(photos)
    .values({
      ...{ id: randomUUID(), content, bytes: content.length, width: 1200, height: 1600 },
      page: 1,
      ...values,
    })
    .returning({ id: photos.id });
  return row!;
}

/** Changes the one settings row, for example to give the pharmacy a GST number. */
export async function updateSettings(
  db: Db,
  values: Values<typeof clinicSettings.$inferInsert>
) {
  const [row] = await db.update(clinicSettings).set(values).returning();
  return row!;
}
