import { and, asc, eq, isNull } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissionCharges, admissions, doctors, services } from '@/db/schema';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from '../audit';
import {
  type CreatedBill,
  findBillByRequest,
  insertBill,
  lockAdmission,
  lockPatient,
  type PaymentInput,
  type PreparedLine,
} from '../bills';
import { accountBills } from './views';

/**
 * Ends the stay and makes its one final bill: every charge that was not removed, and
 * a line for each pharmacy and lab bill on the account. Deposits become payments on
 * it. `cancelBill` undoes all of this.
 */
export async function dischargeAndBill(
  db: Db,
  actor: Actor,
  input: {
    /** Made once per form, so that a double click cannot make two bills. */
    requestId: string;
    admissionId: number;
    discountPaise: number;
    discountReason?: string | null;
    payments: PaymentInput[];
  }
): Promise<CreatedBill> {
  assertCan(actor, 'bill.create.ipd');
  const { admissionId } = input;
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ patientId: admissions.patientId })
      .from(admissions)
      .where(eq(admissions.id, admissionId));
    if (!found) throw new NotFoundError('Admission not found.');
    const { patientId } = found;
    await lockPatient(tx, patientId);
    const { status, doctorId } = await lockAdmission(tx, admissionId);
    const { requestId } = input;
    const request = { requestId, type: 'ipd', patientId, admissionId } as const;
    const earlier = await findBillByRequest(tx, request);
    if (earlier) return earlier;
    if (status !== 'admitted') {
      throw new ConflictError('This patient is already discharged.');
    }

    const lines = [
      ...(await chargeLines(tx, admissionId)),
      ...(await linkedLines(tx, admissionId)),
    ];
    if (lines.length === 0) {
      throw new ValidationError(
        'There is nothing to bill yet. Add the charges for this stay first.'
      );
    }
    const bill = await insertBill(tx, actor, {
      ...request,
      doctorId,
      lines,
      discountPaise: input.discountPaise,
      discountReason: input.discountReason,
      payments: input.payments,
    });
    await tx
      .update(admissions)
      .set({
        status: 'discharged',
        dischargedAt: new Date(),
        finalBillId: bill.billId,
      })
      .where(eq(admissions.id, admissionId));
    await logAudit(tx, actor, 'admission.discharge', 'admission', admissionId, {
      billId: bill.billId,
    });
    return bill;
  });
}

async function chargeLines(tx: Db, admissionId: number): Promise<PreparedLine[]> {
  const rows = await tx
    .select({
      charge: admissionCharges,
      sac: services.sac,
      shareBp: doctors.shareBp,
    })
    .from(admissionCharges)
    .leftJoin(services, eq(services.id, admissionCharges.serviceId))
    .leftJoin(doctors, eq(doctors.id, admissionCharges.doctorId))
    .where(
      and(
        eq(admissionCharges.admissionId, admissionId),
        isNull(admissionCharges.removedAt)
      )
    )
    .orderBy(asc(admissionCharges.id));
  return rows.map(({ charge, sac, shareBp }) => ({
    kind: charge.serviceId === null ? 'custom' : 'service',
    description: charge.description,
    qty: charge.qty,
    unitPricePaise: charge.unitPricePaise,
    grossPaise: charge.qty * charge.unitPricePaise,
    gstRateBp: charge.gstRateBp,
    hsnSac: sac,
    serviceId: charge.serviceId,
    doctorId: charge.doctorId,
    shareBp,
  }));
}

async function linkedLines(tx: Db, admissionId: number): Promise<PreparedLine[]> {
  return (await accountBills(tx, admissionId)).map((bill) => ({
    kind: 'linked_bill',
    description: `${bill.type === 'pharmacy' ? 'Pharmacy' : 'Lab'} bill ${bill.billNo}`,
    qty: 1,
    unitPricePaise: bill.totalPaise,
    grossPaise: bill.totalPaise,
    gstRateBp: 0,
    linkedBillId: bill.id,
  }));
}
