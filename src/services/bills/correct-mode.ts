import { eq } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { payments } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from '../audit';
import { lockPatient } from './locks';
import { assertCashAllowed, type PaymentMode } from './money';

/**
 * Puts right a payment saved under the wrong mode, on the day it was taken. Nothing but
 * the mode changes, so the reason is kept in the audit log.
 */
export async function correctPaymentMode(
  db: Db,
  actor: Actor,
  input: { paymentId: number; mode: PaymentMode; reason: string }
): Promise<void> {
  assertCan(actor, 'money.reverse');
  const { paymentId, mode } = input;
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError('Write the reason.', 'reason');

  await db.transaction(async (tx) => {
    const find = async () =>
      (await tx.select().from(payments).where(eq(payments.id, paymentId)))[0];
    const found = await find();
    if (!found) throw new NotFoundError('Payment not found.');
    await lockPatient(tx, found.patientId);
    // Read again: only now can nobody else change it.
    const payment = (await find())!;

    if (payment.kind === 'refund') {
      throw new ConflictError('The mode of a refund cannot be corrected.');
    }
    if (istDate(payment.createdAt) !== istDate()) {
      throw new ConflictError(
        'The payment mode can be corrected only on the day the payment was taken.'
      );
    }
    if (payment.mode === mode) {
      throw new ValidationError('It is already saved under this mode.', 'mode');
    }
    await assertCashAllowed(tx, payment, mode === 'cash' ? payment.amountPaise : 0);
    await tx.update(payments).set({ mode }).where(eq(payments.id, paymentId));
    await logAudit(tx, actor, 'payment.correct_mode', 'payment', paymentId, {
      fromMode: payment.mode,
      mode,
      amountPaise: payment.amountPaise,
      reason,
    });
  });
}
