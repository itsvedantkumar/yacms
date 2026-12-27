import { and, eq } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissionCharges, type doctors, services } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from '../audit';
import { activeDoctor, lockOpenStay } from './admit';

/** From the IPD price list, or "Other item" with a typed amount. */
export type ChargeInput =
  | { serviceId: number; qty: number; doctorId?: number | null }
  | { serviceId?: undefined; description: string; amountPaise: number };

const MAX_QTY = 9999;

/** Puts a charge on an open stay. The price is the one on the price list today. */
export async function addCharge(
  db: Db,
  actor: Actor,
  input: ChargeInput & { admissionId: number }
): Promise<{ chargeId: number; description: string; amountPaise: number }> {
  assertCan(actor, 'admission.manage');
  return db.transaction(async (tx) => {
    await lockOpenStay(tx, input.admissionId);
    const charge =
      input.serviceId === undefined ? otherItem(input) : await listItem(tx, input);
    const [row] = await tx
      .insert(admissionCharges)
      .values({
        ...charge,
        admissionId: input.admissionId,
        chargedOn: istDate(),
        createdBy: actor.id,
      })
      .returning({ id: admissionCharges.id });
    const amountPaise = charge.qty * charge.unitPricePaise;
    await logAudit(tx, actor, 'charge.add', 'admission_charge', row!.id, {
      admissionId: input.admissionId,
      amountPaise,
    });
    return { chargeId: row!.id, description: charge.description, amountPaise };
  });
}

/** The charge stays on record, struck through, and is left off the bill. */
export async function removeCharge(
  db: Db,
  actor: Actor,
  input: { chargeId: number; reason: string }
): Promise<void> {
  assertCan(actor, 'admission.manage');
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError('Write the reason.', 'reason');

  await db.transaction(async (tx) => {
    const byId = eq(admissionCharges.id, input.chargeId);
    const [found] = await tx
      .select({ admissionId: admissionCharges.admissionId })
      .from(admissionCharges)
      .where(byId);
    if (!found) throw new NotFoundError('Charge not found.');
    await lockOpenStay(tx, found.admissionId);
    // Read again: someone else may have removed it before the lock.
    const [charge] = await tx.select().from(admissionCharges).where(byId);
    if (charge!.removedAt) throw new ConflictError('This charge is already removed.');

    await tx
      .update(admissionCharges)
      .set({ removedBy: actor.id, removedAt: new Date(), removeReason: reason })
      .where(byId);
    await logAudit(tx, actor, 'charge.remove', 'admission_charge', input.chargeId, {
      admissionId: found.admissionId,
      amountPaise: charge!.qty * charge!.unitPricePaise,
    });
  });
}

async function listItem(tx: Db, input: Extract<ChargeInput, { serviceId: number }>) {
  const { serviceId, qty, doctorId } = input;
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
    throw new ValidationError('Enter 1 to 9999.', 'qty');
  }
  const [service] = await tx
    .select()
    .from(services)
    .where(
      and(
        eq(services.id, serviceId),
        eq(services.dept, 'ipd'),
        eq(services.isActive, true)
      )
    );
  if (!service) {
    throw new ValidationError('This is no longer on the price list.', 'serviceId');
  }
  if (!service.isDoctorFee) return pricedItem(service, qty, null);
  if (!doctorId) {
    throw new ValidationError(`Choose the doctor for ${service.name}.`, 'doctorId');
  }
  return pricedItem(service, qty, await activeDoctor(tx, doctorId));
}

/** A charge at the price of today. Only a doctor fee keeps the doctor. */
export function pricedItem(
  service: typeof services.$inferSelect,
  qty: number,
  doctor: typeof doctors.$inferSelect | null
) {
  const feeOf = service.isDoctorFee ? doctor : null;
  return {
    serviceId: service.id,
    qty,
    unitPricePaise: service.pricePaise,
    gstRateBp: service.gstRateBp,
    description: feeOf ? `${service.name}, ${feeOf.name}` : service.name,
    doctorId: feeOf?.id,
  };
}

function otherItem(input: Extract<ChargeInput, { description: string }>) {
  const description = input.description.trim();
  if (!description) throw new ValidationError('Write what it is for.', 'description');
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new ValidationError('Enter an amount above zero.', 'amount');
  }
  return { description, qty: 1, unitPricePaise: input.amountPaise, gstRateBp: 0 };
}
