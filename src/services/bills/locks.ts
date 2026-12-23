import { eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { admissions, bills, patients } from '@/db/schema';
import { NotFoundError } from '@/domain/errors';

/*
 * Everything that moves a patient's money first locks the patient, so two such
 * changes for one patient never overlap. Lock in this order, or two transactions
 * can wait for each other forever:
 *
 *   sitting, patient, admission, bill, appointment, medicine batches by id,
 *   number series
 *
 * The sitting is first because booking and billing can share one transaction.
 *
 * `no key update` shuts out other lockers but, unlike `update`, not a transaction
 * that only inserts a row pointing at this one.
 */

export async function lockPatient(tx: Db, patientId: number) {
  const [row] = await tx
    .select()
    .from(patients)
    .where(eq(patients.id, patientId))
    .for('no key update');
  if (!row) throw new NotFoundError('Patient not found.');
  return row;
}

export async function lockAdmission(tx: Db, admissionId: number) {
  const [row] = await tx
    .select()
    .from(admissions)
    .where(eq(admissions.id, admissionId))
    .for('no key update');
  if (!row) throw new NotFoundError('Admission not found.');
  return row;
}

export async function lockBill(tx: Db, billId: number) {
  const [row] = await tx
    .select()
    .from(bills)
    .where(eq(bills.id, billId))
    .for('no key update');
  if (!row) throw new NotFoundError('Bill not found.');
  return row;
}
