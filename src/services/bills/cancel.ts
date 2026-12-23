import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, appointments, bills, payments } from '@/db/schema';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from '../audit';
import { lockAdmission, lockBill, lockPatient } from './locks';
import { insertPayment, type PaymentMode } from './money';
import type { PaymentResult } from './payments';
import { returnStock } from './stock';

/**
 * Cancels a bill, which keeps its number. Money paid is given back in `refundMode`,
 * stock returns and the visit can be billed again. Cancelling an IPD final bill gives
 * nothing back: it reopens the admission, with its payments as deposits again.
 */
export async function cancelBill(
  db: Db,
  actor: Actor,
  input: { billId: number; reason: string; refundMode?: PaymentMode }
): Promise<{ refund: PaymentResult | null }> {
  assertCan(actor, 'money.reverse');
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError('Write the reason for cancelling.', 'reason');

  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ patientId: bills.patientId, admissionId: bills.admissionId })
      .from(bills)
      .where(eq(bills.id, input.billId));
    if (!found) throw new NotFoundError('Bill not found.');
    await lockPatient(tx, found.patientId);
    if (found.admissionId !== null) await lockAdmission(tx, found.admissionId);
    const bill = await lockBill(tx, input.billId);
    if (bill.status === 'cancelled') {
      throw new ConflictError('This bill is already cancelled.');
    }
    if (bill.settledInBillId !== null) {
      throw new ConflictError('Cancel the IPD final bill first.');
    }
    const refundPaise = bill.type === 'ipd' ? 0 : bill.paidPaise;
    if (refundPaise > 0 && !input.refundMode) {
      throw new ValidationError('Choose how the money is given back.', 'refundMode');
    }

    await tx
      .update(bills)
      .set({
        status: 'cancelled',
        // Refunded below, or moved back to the admission.
        paidPaise: 0,
        cancelledBy: actor.id,
        cancelledAt: new Date(),
        cancelReason: reason,
      })
      .where(eq(bills.id, bill.id));
    if (bill.type === 'ipd') await reopenAdmission(tx, bill);
    if (bill.type === 'pharmacy') await returnStock(tx, actor, bill.id, reason);
    if (bill.appointmentId !== null) {
      await tx
        .update(appointments)
        .set({ billId: null })
        .where(eq(appointments.id, bill.appointmentId));
    }
    await logAudit(tx, actor, 'bill.cancel', 'bill', bill.id, {
      totalPaise: bill.totalPaise,
      refundPaise,
    });
    if (refundPaise === 0) return { refund: null };

    const refund = await insertPayment(tx, actor, {
      kind: 'refund',
      requestId: randomUUID(),
      mode: input.refundMode!,
      amountPaise: refundPaise,
      reason,
      patientId: bill.patientId,
      billId: bill.id,
      admissionId: null,
    });
    await logAudit(tx, actor, 'payment.refund', 'payment', refund.paymentId, {
      billId: bill.id,
      mode: input.refundMode,
      amountPaise: refundPaise,
    });
    return { refund };
  });
}

/** Undoes what `insertBill` and the discharge did for a final bill. */
async function reopenAdmission(tx: Db, bill: typeof bills.$inferSelect) {
  const [open] = await tx
    .select({ id: admissions.id })
    .from(admissions)
    .where(
      and(eq(admissions.patientId, bill.patientId), eq(admissions.status, 'admitted'))
    );
  if (open) {
    throw new ConflictError(
      'This patient has been admitted again. Discharge that admission before cancelling this bill.'
    );
  }
  await tx
    .update(admissions)
    .set({ status: 'admitted', dischargedAt: null, finalBillId: null })
    .where(eq(admissions.id, bill.admissionId!));
  await tx.update(payments).set({ billId: null }).where(eq(payments.billId, bill.id));
  await tx
    .update(bills)
    .set({ settledInBillId: null })
    .where(eq(bills.settledInBillId, bill.id));
}
