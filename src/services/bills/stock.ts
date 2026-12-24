import { and, asc, eq, gt, gte, inArray, sql } from 'drizzle-orm';
import type { Actor } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { billItems, medicineBatches, medicines, stockMovements } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { splitAcrossBatches } from '@/domain/stock';
import type { PreparedLine } from './insert';

type SaleLine = { medicineId: number; qty: number };

/** Takes the medicines out of stock, earliest expiry first, one bill line per batch. */
export async function takeStock(
  tx: Db,
  saleLines: SaleLine[],
  hasPrescriber: boolean
): Promise<PreparedLine[]> {
  // One total per medicine, so a medicine entered twice is checked and priced once.
  const wanted = new Map<number, number>();
  for (const { medicineId, qty } of saleLines) {
    wanted.set(medicineId, (wanted.get(medicineId) ?? 0) + qty);
  }
  const ids = [...wanted.keys()];
  const found = await tx.select().from(medicines).where(inArray(medicines.id, ids));
  const batches = await tx
    .select()
    .from(medicineBatches)
    .where(
      and(
        inArray(medicineBatches.medicineId, ids),
        gt(medicineBatches.qtyOnHand, 0),
        gte(medicineBatches.expiry, istDate())
      )
    )
    .orderBy(asc(medicineBatches.id))
    .for('no key update');
  // Locked by id; sold by expiry. The sort keeps the id order within one expiry.
  batches.sort((a, b) => (a.expiry < b.expiry ? -1 : a.expiry > b.expiry ? 1 : 0));

  const lines: PreparedLine[] = [];
  for (const [medicineId, qty] of wanted) {
    const medicine = found.find((m) => m.id === medicineId);
    if (!medicine?.isActive) {
      throw new NotFoundError('A medicine on this bill is no longer on the list.');
    }
    if (medicine.scheduleH1 && !hasPrescriber) {
      throw new ValidationError(
        `${medicine.name} is a Schedule H1 medicine. Choose the doctor who prescribed it, or type the name and address.`,
        'prescriberName'
      );
    }
    const own = batches.filter((batch) => batch.medicineId === medicineId);
    const inStock = own.reduce((sum, batch) => sum + batch.qtyOnHand, 0);
    if (inStock < qty) {
      throw new ValidationError(
        `Only ${inStock} ${medicine.unit} of ${medicine.name} in stock.`,
        'lines'
      );
    }
    for (const { batch, qty: taken, grossPaise } of splitAcrossBatches(own, qty)) {
      await reduceBatch(tx, batch.id, taken);
      lines.push({
        kind: 'medicine',
        description: medicine.name,
        qty: taken,
        unitPricePaise: Math.round(batch.packMrpPaise / batch.packSize),
        grossPaise,
        gstRateBp: medicine.gstRateBp,
        hsnSac: medicine.hsn,
        medicineId,
        batchId: batch.id,
        batchNo: batch.batchNo,
        expiry: batch.expiry,
        manufacturer: medicine.manufacturer,
        scheduleH1: medicine.scheduleH1,
      });
    }
  }
  return lines;
}

async function reduceBatch(tx: Db, batchId: number, qty: number) {
  const changed = await tx
    .update(medicineBatches)
    .set({ qtyOnHand: sql`${medicineBatches.qtyOnHand} - ${qty}` })
    .where(and(eq(medicineBatches.id, batchId), gte(medicineBatches.qtyOnHand, qty)))
    .returning({ id: medicineBatches.id });
  if (changed.length === 0) {
    throw new ConflictError('The stock has just changed. Please try again.');
  }
}

/** Logs what `takeStock` took, once the bill has an id. */
export async function logSale(
  tx: Db,
  actor: Actor,
  billId: number,
  lines: PreparedLine[]
) {
  await tx.insert(stockMovements).values(
    lines.map((line) => ({
      batchId: line.batchId!,
      kind: 'sale' as const,
      qtyDelta: -line.qty,
      billId,
      createdBy: actor.id,
    }))
  );
}

/** Puts everything sold on a bill back into its batches. */
export async function returnStock(tx: Db, actor: Actor, billId: number, reason: string) {
  const sold = await tx
    .select({ batchId: billItems.batchId, qty: billItems.qty })
    .from(billItems)
    .where(eq(billItems.billId, billId))
    .orderBy(asc(billItems.batchId));
  for (const { batchId, qty } of sold) {
    await tx
      .update(medicineBatches)
      .set({ qtyOnHand: sql`${medicineBatches.qtyOnHand} + ${qty}` })
      .where(eq(medicineBatches.id, batchId!));
  }
  await tx.insert(stockMovements).values(
    sold.map(({ batchId, qty }) => ({
      batchId: batchId!,
      kind: 'sale_cancel' as const,
      qtyDelta: qty,
      billId,
      reason,
      createdBy: actor.id,
    }))
  );
}
