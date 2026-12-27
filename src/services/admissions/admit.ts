import { and, eq } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, doctors } from '@/db/schema';
import { ConflictError, ValidationError } from '@/domain/errors';
import { logAudit } from '../audit';
import { lockAdmission, lockPatient } from '../bills';
import { nextNumber } from '../number-series';

export type StayDetails = {
  doctorId: number;
  room?: string | null;
  attendantName?: string | null;
  attendantPhone?: string | null;
};
export type AdmitInput = StayDetails & { patientId: number };

/** Starts a stay. A patient can have only one at a time. */
export async function admitPatient(
  db: Db,
  actor: Actor,
  input: AdmitInput
): Promise<{ admissionId: number; ipNo: string }> {
  assertCan(actor, 'admission.manage');
  const details = cleanDetails(input);
  return db.transaction(async (tx) => {
    await lockPatient(tx, input.patientId);
    const open = await getOpenAdmission(tx, actor, input.patientId);
    if (open) {
      throw new ConflictError(`This patient is already admitted (${open.ipNo}).`);
    }
    await activeDoctor(tx, input.doctorId);

    const admittedAt = new Date();
    const ipNo = await nextNumber(tx, 'ADM', admittedAt);
    const [row] = await tx
      .insert(admissions)
      .values({
        ipNo,
        patientId: input.patientId,
        ...details,
        status: 'admitted',
        admittedAt,
        createdBy: actor.id,
      })
      .returning({ id: admissions.id });
    await logAudit(tx, actor, 'admission.create', 'admission', row!.id);
    return { admissionId: row!.id, ipNo };
  });
}

/** Corrects the room, the doctor or the attendant while the stay is open. */
export async function updateStay(
  db: Db,
  actor: Actor,
  input: StayDetails & { admissionId: number }
): Promise<void> {
  assertCan(actor, 'admission.manage');
  const { admissionId } = input;
  const details = cleanDetails(input);
  await db.transaction(async (tx) => {
    const before = await lockOpenStay(tx, admissionId);
    // The doctor of the stay may have left the list since.
    if (details.doctorId !== before.doctorId) await activeDoctor(tx, details.doctorId);
    await tx.update(admissions).set(details).where(eq(admissions.id, admissionId));
    await logAudit(tx, actor, 'admission.update', 'admission', admissionId, {
      doctorId: details.doctorId,
    });
  });
}

/** Discharge takes the same lock, so a change is on the final bill or refused. */
export async function lockOpenStay(tx: Db, admissionId: number) {
  const stay = await lockAdmission(tx, admissionId);
  if (stay.status !== 'admitted') {
    throw new ConflictError(
      'This patient is already discharged, so the stay cannot be changed.'
    );
  }
  return stay;
}

function cleanDetails(input: StayDetails) {
  const attendantPhone = input.attendantPhone?.trim() || null;
  if (attendantPhone && !/^[6-9]\d{9}$/.test(attendantPhone)) {
    throw new ValidationError(
      'Enter a 10-digit mobile number starting with 6, 7, 8 or 9, or leave it empty.',
      'attendantPhone'
    );
  }
  return {
    doctorId: input.doctorId,
    room: input.room?.trim() || null,
    attendantName: input.attendantName?.trim() || null,
    attendantPhone,
  };
}

/** The stay this patient is in now, for the desks that can put a bill on its account. */
export async function getOpenAdmission(
  db: Db,
  actor: Actor,
  patientId: number
): Promise<{ id: number; ipNo: string; room: string | null } | null> {
  assertCan(actor, 'admission.list');
  const [open] = await db
    .select({ id: admissions.id, ipNo: admissions.ipNo, room: admissions.room })
    .from(admissions)
    .where(and(eq(admissions.patientId, patientId), eq(admissions.status, 'admitted')));
  return open ?? null;
}

export async function activeDoctor(tx: Db, doctorId: number) {
  const [doctor] = await tx
    .select()
    .from(doctors)
    .where(and(eq(doctors.id, doctorId), eq(doctors.isActive, true)));
  if (!doctor) {
    throw new ValidationError('This doctor is no longer on the list.', 'doctorId');
  }
  return doctor;
}
