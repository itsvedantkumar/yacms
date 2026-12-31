import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  ne,
  notExists,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import {
  billItems,
  bills,
  clinicSettings,
  doctors,
  medicineBatches,
  medicines,
  patients,
  photos,
  stockMovements,
  users,
} from '@/db/schema';
import { istDate, istDayRange } from '@/domain/dates';
import { ConflictError, NotFoundError, ValidationError } from '@/domain/errors';
import { formatINR } from '@/domain/money';
import { formatExpiry, type MedicineUnit } from '@/domain/stock';
import { changedFields, logAudit } from './audit';
import { createBill, type CreateBillInput } from './bills';

/*
 * Medicines and their stock, counted in units (tablets), not packs. Selling goes
 * through `createBill`, which picks the batches; the rest of the stock work is here.
 */

export type Medicine = typeof medicines.$inferSelect;
export type MedicineBatch = typeof medicineBatches.$inferSelect;

const EXPIRING_DAYS = 90;
const SEARCH_LIMIT = 20;
const LOOKUP_BATCHES = 10;
/** Far more than a clinic holds; catches a batch number typed as a quantity. */
const MAX_UNITS = 1_000_000;

// Selling

/** What the sale form needs to show stock and price exactly as the bill will have them. */
export type SaleMedicine = Pick<
  Medicine,
  'id' | 'name' | 'manufacturer' | 'unit' | 'gstRateBp' | 'scheduleH1'
> & {
  /** In selling order, for `splitAcrossBatches`. Without expired and empty ones. */
  batches: Pick<
    MedicineBatch,
    'batchNo' | 'expiry' | 'packSize' | 'packMrpPaise' | 'qtyOnHand'
  >[];
};

/** By any part of the name, those that start with it first. */
export async function searchMedicines(
  db: Db,
  actor: Actor,
  q: string
): Promise<SaleMedicine[]> {
  assertCan(actor, 'bill.create.pharmacy');
  return withBatches(db, await findByName(db, q, eq(medicines.isActive, true)));
}

async function findByName(db: Db, q: string, where?: SQL): Promise<Medicine[]> {
  const text = q.trim();
  if (text.length < 2 || text.length > 60) return [];
  const pattern = text.replace(/[\\%_]/g, '\\$&');
  return db
    .select()
    .from(medicines)
    .where(and(where, ilike(medicines.name, `%${pattern}%`)))
    .orderBy(
      desc(ilike(medicines.name, `${pattern}%`)),
      asc(medicines.name),
      asc(medicines.id)
    )
    .limit(SEARCH_LIMIT);
}

async function withBatches(db: Db, rows: Medicine[]): Promise<SaleMedicine[]> {
  const ids = rows.map(({ id }) => id);
  const batches = await db
    .select()
    .from(medicineBatches)
    .where(and(inArray(medicineBatches.medicineId, ids), isSellable()))
    // The order of `takeStock`.
    .orderBy(asc(medicineBatches.expiry), asc(medicineBatches.id));
  return rows.map(({ id, name, manufacturer, unit, gstRateBp, scheduleH1 }) => ({
    ...{ id, name, manufacturer, unit, gstRateBp, scheduleH1 },
    batches: batches
      .filter((batch) => batch.medicineId === id)
      .map(({ batchNo, expiry, packSize, packMrpPaise, qtyOnHand }) => ({
        ...{ batchNo, expiry, packSize, packMrpPaise, qtyOnHand },
      })),
  }));
}

/** A medicine can be sold up to and including its expiry date. */
const isSellable = () =>
  and(gt(medicineBatches.qtyOnHand, 0), gte(medicineBatches.expiry, istDate()));

/** Whether a sale carries GST, by the same rules as `insertBill`. */
export async function saleTaxRules(
  db: Db,
  actor: Actor
): Promise<{ taxed: boolean; taxedOnIpdAccount: boolean }> {
  assertCan(actor, 'bill.create.pharmacy');
  const [settings] = await db.select().from(clinicSettings);
  const taxed = Boolean(settings!.pharmacyGstin);
  return { taxed, taxedOnIpdAccount: taxed && !settings!.ipdMedicinesExempt };
}

export type SaleInput = Omit<CreateBillInput, 'type' | 'lines'> & {
  lines: { medicineId: number; qty: number }[];
  /** The total on the screen, which is what the customer has been told. */
  expectedTotalPaise: number;
};

class TotalChanged extends Error {}

/**
 * Makes the bill, unless its total is not the one shown: someone else sold from the
 * same batch meanwhile. Then nothing is saved and `changed` has the stock as it is now.
 * A form that already made its bill gets that bill, whatever was changed in it since.
 */
export async function sellMedicines(
  db: Db,
  actor: Actor,
  { expectedTotalPaise, lines, ...sale }: SaleInput
): Promise<{ billId: number; changed?: undefined } | { changed: SaleMedicine[] }> {
  assertCan(actor, 'bill.create.pharmacy');
  try {
    return await db.transaction(async (tx) => {
      const [earlier] = await tx
        .select({ id: bills.id })
        .from(bills)
        .where(eq(bills.requestId, sale.requestId));
      const { billId } = await createBill(tx, actor, {
        ...sale,
        type: 'pharmacy',
        lines: lines.map((line) => ({ kind: 'medicine', ...line })),
      });
      if (earlier) return { billId };
      const [bill] = await tx
        .select({ totalPaise: bills.totalPaise })
        .from(bills)
        .where(eq(bills.id, billId));
      if (bill!.totalPaise !== expectedTotalPaise) throw new TotalChanged();
      return { billId };
    });
  } catch (error) {
    if (!(error instanceof TotalChanged)) throw error;
  }
  const ids = lines.map(({ medicineId }) => medicineId);
  const rows = await db.select().from(medicines).where(inArray(medicines.id, ids));
  return { changed: await withBatches(db, rows) };
}

// Medicines

export type MedicineInput = {
  /** Left out for a new medicine. */
  medicineId?: number;
  name: string;
  manufacturer?: string;
  unit: MedicineUnit;
  reorderLevel: number;
  gstRateBp: number;
  hsn: string;
  scheduleH1: boolean;
  isActive: boolean;
};

export async function saveMedicine(
  db: Db,
  actor: Actor,
  { medicineId, ...input }: MedicineInput
): Promise<{ medicineId: number }> {
  assertCan(actor, 'stock.manage');
  const name = input.name.trim();
  const manufacturer = input.manufacturer?.trim() || null;
  if (!name) throw new ValidationError('Enter the name of the medicine.', 'name');
  if (!isWholeBetween(input.reorderLevel, 0, MAX_UNITS)) {
    throw new ValidationError('Enter a number, or 0.', 'reorderLevel');
  }
  if (!isWholeBetween(input.gstRateBp, 0, 10_000)) {
    throw new ValidationError('Choose the GST rate.', 'gstRateBp');
  }
  const hsn = input.hsn.trim();
  if (!/^\d{4,8}$/.test(hsn)) {
    throw new ValidationError('The HSN code has 4 to 8 digits.', 'hsn');
  }
  const values = { ...input, name, manufacturer, hsn };
  return db.transaction(async (tx) => {
    const [same] = await tx
      .select({ id: medicines.id })
      .from(medicines)
      .where(
        and(
          sql`lower(${medicines.name}) = lower(${name})`,
          sql`lower(coalesce(${medicines.manufacturer}, '')) = lower(${manufacturer ?? ''})`,
          medicineId === undefined ? undefined : ne(medicines.id, medicineId)
        )
      );
    if (same) throw new ValidationError('This medicine is already on the list.', 'name');

    if (medicineId === undefined) {
      const [added] = await tx.insert(medicines).values(values).returning();
      const { id, scheduleH1, gstRateBp, isActive } = added!;
      await logAudit(tx, actor, 'medicine.create', 'medicine', id, {
        scheduleH1,
        gstRateBp,
        isActive,
      });
      return { medicineId: id };
    }
    const [medicine] = await tx
      .select()
      .from(medicines)
      .where(eq(medicines.id, medicineId))
      .for('no key update');
    if (!medicine) throw new NotFoundError('Medicine not found.');
    const fields = changedFields(medicine, values);
    if (fields.length === 0) return { medicineId };
    await tx.update(medicines).set(values).where(eq(medicines.id, medicineId));
    const decisive = LOGGED_VALUES.filter((name) => fields.includes(name));
    const valuesOf = (row: typeof values) =>
      Object.fromEntries(decisive.map((name) => [name, row[name]]));
    await logAudit(tx, actor, 'medicine.update', 'medicine', medicineId, {
      fields,
      from: valuesOf(medicine as typeof values),
      to: valuesOf(values),
    });
    return { medicineId };
  });
}

/** They decide whether a sale asks for a prescriber, its tax, and if it can be made. */
const LOGGED_VALUES = ['scheduleH1', 'gstRateBp', 'isActive'] as const;

/** With the delivery whose bill can be looked at: the newest one with a photo of it. */
export type ReceivedBatch = MedicineBatch & { billDeliveryId: string | null };

/** With every batch it ever had, earliest expiry first. */
export async function getMedicine(
  db: Db,
  actor: Actor,
  medicineId: number
): Promise<{ medicine: Medicine; batches: ReceivedBatch[] }> {
  assertCan(actor, 'stock.manage');
  const [medicine] = await db
    .select()
    .from(medicines)
    .where(eq(medicines.id, medicineId));
  if (!medicine) throw new NotFoundError('Medicine not found.');
  const billed = db
    .selectDistinctOn([stockMovements.batchId], {
      batchId: stockMovements.batchId,
      deliveryId: stockMovements.requestId,
    })
    .from(stockMovements)
    .innerJoin(photos, eq(photos.deliveryId, stockMovements.requestId))
    .where(eq(stockMovements.kind, 'stock_in'))
    .orderBy(asc(stockMovements.batchId), desc(stockMovements.id))
    .as('billed');
  const batches = await db
    .select({ ...getTableColumns(medicineBatches), billDeliveryId: billed.deliveryId })
    .from(medicineBatches)
    .leftJoin(billed, eq(billed.batchId, medicineBatches.id))
    .where(eq(medicineBatches.medicineId, medicineId))
    .orderBy(asc(medicineBatches.expiry), asc(medicineBatches.id));
  return { medicine, batches };
}

/** `inStock` leaves out expired batches. */
export type MedicineStock = Medicine & { inStock: number };

export type StockBatch = Pick<
  MedicineBatch,
  'id' | 'batchNo' | 'mfgDate' | 'expiry' | 'packSize' | 'packMrpPaise' | 'qtyOnHand'
>;
/** With the batches in stock, also expired ones, earliest expiry first. */
export type ListedMedicine = MedicineStock & { batches: StockBatch[] };

/** All of them, also those no longer sold, by name. */
export async function listMedicines(db: Db, actor: Actor): Promise<ListedMedicine[]> {
  assertCan(actor, 'stock.manage');
  const { id, batchNo, mfgDate, expiry, packSize, packMrpPaise, qtyOnHand } =
    medicineBatches;
  const rows = await db
    .select({
      medicine: medicines,
      batch: { id, batchNo, mfgDate, expiry, packSize, packMrpPaise, qtyOnHand },
    })
    .from(medicines)
    .leftJoin(
      medicineBatches,
      and(eq(medicineBatches.medicineId, medicines.id), gt(qtyOnHand, 0))
    )
    .orderBy(sql`lower(${medicines.name})`, asc(medicines.id), asc(expiry), asc(id));
  const today = istDate();
  const listed = new Map<number, ListedMedicine>();
  for (const { medicine, batch } of rows) {
    const row = listed.get(medicine.id) ?? { ...medicine, inStock: 0, batches: [] };
    listed.set(medicine.id, row);
    if (!batch) continue;
    row.batches.push(batch);
    if (batch.expiry >= today) row.inStock += batch.qtyOnHand;
  }
  return [...listed.values()];
}

/** How many units of each can still be sold; one without stock is not in the map. */
export async function unitsInStock(
  db: Db,
  actor: Actor,
  medicineIds: number[]
): Promise<Map<number, number>> {
  assertCan(actor, 'stock.manage');
  const { medicineId, qtyOnHand } = medicineBatches;
  const rows = await db
    .select({ medicineId, units: sql<number>`sum(${qtyOnHand})`.mapWith(Number) })
    .from(medicineBatches)
    .where(and(inArray(medicineId, medicineIds), isSellable()))
    .groupBy(medicineId);
  return new Map(rows.map(({ medicineId, units }) => [medicineId, units]));
}

/** Medicines on sale with stock at or below their reorder level. */
export async function lowStock(db: Db, actor: Actor): Promise<MedicineStock[]> {
  assertCan(actor, 'stock.manage');
  const inStock = sql<number>`coalesce(sum(${medicineBatches.qtyOnHand}), 0)`.mapWith(
    Number
  );
  return db
    .select({ ...getTableColumns(medicines), inStock })
    .from(medicines)
    .leftJoin(
      medicineBatches,
      and(eq(medicineBatches.medicineId, medicines.id), isSellable())
    )
    .where(eq(medicines.isActive, true))
    .groupBy(medicines.id)
    .having(lte(inStock, medicines.reorderLevel))
    .orderBy(sql`lower(${medicines.name})`, asc(medicines.id));
}

// Deliveries

/** What the delivery form fills in by itself: the pack and price that came in last. */
export type DeliveryMedicine = Pick<Medicine, 'id' | 'name' | 'manufacturer' | 'unit'> & {
  lastBatch: Pick<MedicineBatch, 'packSize' | 'packMrpPaise' | 'supplier'> | null;
};

/** The same medicines as `searchMedicines`, for buying instead of selling. */
export async function searchDeliveryMedicines(
  db: Db,
  actor: Actor,
  q: string
): Promise<DeliveryMedicine[]> {
  assertCan(actor, 'stock.manage');
  return withLastBatch(db, await findByName(db, q, eq(medicines.isActive, true)));
}

/** For an assistant: what is on the list and on its packs, but not how much there is. */
export type MedicineLookup = Pick<
  Medicine,
  'id' | 'name' | 'manufacturer' | 'unit' | 'isActive'
> & {
  /** The newest first, ten at most. */
  batches: Pick<
    MedicineBatch,
    'batchNo' | 'expiry' | 'mfgDate' | 'packSize' | 'packMrpPaise'
  >[];
};

/** By any part of the name like `searchMedicines`, also those no longer sold. */
export async function lookUpMedicines(
  db: Db,
  actor: Actor,
  q: string
): Promise<MedicineLookup[]> {
  assertCan(actor, 'stock.manage');
  const rows = await findByName(db, q);
  const ids = rows.map(({ id }) => id);
  const { id, medicineId, batchNo, expiry, mfgDate, packSize, packMrpPaise } =
    medicineBatches;
  const ranked = db
    .select({
      ...{ medicineId, batchNo, expiry, mfgDate, packSize, packMrpPaise },
      place:
        sql<number>`row_number() over (partition by ${medicineId} order by ${id} desc)`.as(
          'place'
        ),
    })
    .from(medicineBatches)
    .where(inArray(medicineId, ids))
    .as('ranked');
  const newest = await db
    .select()
    .from(ranked)
    .where(lte(ranked.place, LOOKUP_BATCHES))
    .orderBy(asc(ranked.place));
  return rows.map(({ id, name, manufacturer, unit, isActive }) => ({
    ...{ id, name, manufacturer, unit, isActive },
    batches: newest
      .filter((batch) => batch.medicineId === id)
      .map(({ batchNo, expiry, mfgDate, packSize, packMrpPaise }) => ({
        ...{ batchNo, expiry, mfgDate, packSize, packMrpPaise },
      })),
  }));
}

export async function getDeliveryMedicine(
  db: Db,
  actor: Actor,
  medicineId: number
): Promise<DeliveryMedicine> {
  assertCan(actor, 'stock.manage');
  const rows = await db.select().from(medicines).where(eq(medicines.id, medicineId));
  const [medicine] = await withLastBatch(db, rows);
  if (!medicine) throw new NotFoundError('Medicine not found.');
  return medicine;
}

async function withLastBatch(db: Db, rows: Medicine[]): Promise<DeliveryMedicine[]> {
  const ids = rows.map(({ id }) => id);
  const batches = await db
    .selectDistinctOn([medicineBatches.medicineId], {
      medicineId: medicineBatches.medicineId,
      packSize: medicineBatches.packSize,
      packMrpPaise: medicineBatches.packMrpPaise,
      supplier: medicineBatches.supplier,
    })
    .from(medicineBatches)
    .where(inArray(medicineBatches.medicineId, ids))
    .orderBy(asc(medicineBatches.medicineId), desc(medicineBatches.id));
  const lastBatches = new Map(
    batches.map(({ medicineId, ...batch }) => [medicineId, batch])
  );
  return rows.map(({ id, name, manufacturer, unit }) => ({
    ...{ id, name, manufacturer, unit },
    lastBatch: lastBatches.get(id) ?? null,
  }));
}

/** Everyone stock ever came from, by name. */
export async function listSuppliers(db: Db, actor: Actor): Promise<string[]> {
  assertCan(actor, 'stock.manage');
  const rows = await db
    .selectDistinct({ supplier: medicineBatches.supplier })
    .from(medicineBatches)
    .orderBy(asc(medicineBatches.supplier));
  return rows.flatMap(({ supplier }) => supplier ?? []);
}

export type DeliveryRow = {
  medicineId: number;
  batchNo: string;
  /** First day of the printed month, from `parseMfgMonth`; null when it is not known. */
  mfgDate: string | null;
  /** Last day of the printed month, from `parseExpiry`. */
  expiry: string;
  packSize: number;
  packMrpPaise: number;
  packs: number;
};

export type Delivery = {
  /** One per opened form: the same delivery sent again is not added again. */
  requestId: string;
  supplier?: string;
  rows: DeliveryRow[];
};

export type AddedStock = {
  medicineId: number;
  medicineName: string;
  unit: string;
  batchId: number;
  batchNo: string;
  units: number;
};

/**
 * Puts a delivery into stock: all rows or none. More of a batch that is already there is
 * added to it. A refused value is reported as the field `rows.<index>.<name>`.
 */
export async function receiveStock(
  db: Db,
  actor: Actor,
  { requestId, supplier, rows }: Delivery
): Promise<AddedStock[]> {
  assertCan(actor, 'stock.manage');
  if (rows.length === 0) {
    throw new ValidationError('Choose at least one medicine.', 'rows');
  }
  const ids = rows.map(({ medicineId }) => medicineId);
  const from = supplier?.trim() || null;
  const checked = rows.map(checkedRow);
  // One order for everyone, so that two deliveries cannot each hold what the other needs.
  const inOrder = checked
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        a.row.medicineId - b.row.medicineId || (a.row.batchNo < b.row.batchNo ? -1 : 1)
    );

  return db.transaction(async (tx) => {
    await waitForSameForm(tx, requestId);
    const earlier = await findDelivery(tx, requestId, checked);
    if (earlier) return earlier;

    const found = await tx.select().from(medicines).where(inArray(medicines.id, ids));
    const medicineById = new Map(found.map((medicine) => [medicine.id, medicine]));
    // By id, as a sale does.
    await tx
      .select({ id: medicineBatches.id })
      .from(medicineBatches)
      .where(inArray(medicineBatches.medicineId, ids))
      .orderBy(asc(medicineBatches.id))
      .for('no key update');

    // The MRP typed here is what customers pay, so each batch has its entry in the log.
    const added: AddedStock[] = [];
    for (const { row, index } of inOrder) {
      const medicine = medicineById.get(row.medicineId);
      if (!medicine) throw new NotFoundError('Medicine not found.');
      const units = row.packs * row.packSize;
      added[index] = {
        medicineId: medicine.id,
        medicineName: medicine.name,
        unit: medicine.unit,
        batchId: await addToBatch(tx, actor, {
          ...row,
          ...{ requestId, supplier: from, units, index },
        }),
        batchNo: row.batchNo,
        units,
      };
    }
    return added;
  });
}

export type SavedDelivery = {
  /** The request id it was saved with. */
  id: string;
  receivedOn: string;
  supplier: string | null;
  by: string;
  lines: (Pick<
    MedicineBatch,
    'medicineId' | 'batchNo' | 'expiry' | 'packSize' | 'packMrpPaise'
  > & { medicineName: string; unit: string; units: number })[];
};

/** What one delivery put into stock, to compare with the bill of the supplier. */
export async function getDelivery(
  db: Db,
  actor: Actor,
  requestId: string
): Promise<SavedDelivery> {
  assertCan(actor, 'stock.manage');
  const earlier = alias(stockMovements, 'earlier');
  const rows = await db
    .select({
      line: {
        medicineId: medicines.id,
        medicineName: medicines.name,
        unit: medicines.unit,
        batchNo: medicineBatches.batchNo,
        expiry: medicineBatches.expiry,
        packSize: medicineBatches.packSize,
        packMrpPaise: medicineBatches.packMrpPaise,
        units: stockMovements.qtyDelta,
      },
      supplier: medicineBatches.supplier,
      isNewBatch: notExists(
        db
          .select({ id: earlier.id })
          .from(earlier)
          .where(
            and(
              eq(earlier.batchId, stockMovements.batchId),
              lt(earlier.id, stockMovements.id)
            )
          )
      ).mapWith(Boolean),
      by: users.fullName,
      at: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(medicineBatches, eq(medicineBatches.id, stockMovements.batchId))
    .innerJoin(medicines, eq(medicines.id, medicineBatches.medicineId))
    .innerJoin(users, eq(users.id, stockMovements.createdBy))
    .where(
      and(eq(stockMovements.requestId, requestId), eq(stockMovements.kind, 'stock_in'))
    )
    .orderBy(asc(stockMovements.id));
  const [first] = rows;
  if (!first) throw new NotFoundError('Delivery not found.');
  // A batch keeps the supplier it first came from, so one that was there already tells less.
  const { supplier } = rows.find(({ isNewBatch }) => isNewBatch) ?? first;
  return {
    ...{ id: requestId, receivedOn: istDate(first.at), supplier, by: first.by },
    lines: rows.map(({ line }) => line),
  };
}

/** The same form sent twice at once: the second waits here and then finds the first. */
async function waitForSameForm(tx: Db, requestId: string): Promise<void> {
  // `login.ts` has the locks 1 and 2.
  await tx.execute(sql`select pg_advisory_xact_lock(3, hashtext(${requestId}))`);
}

/**
 * A medicine that is not on the list yet, with the first batch of it: both or neither. A
 * refused value is reported under its own name, such as `name` or `expiry`. The same form
 * sent again gives the medicine it made.
 */
export async function addMedicineWithStock(
  db: Db,
  actor: Actor,
  {
    requestId,
    medicine,
    supplier,
    row,
  }: {
    requestId: string;
    medicine: Omit<MedicineInput, 'medicineId'>;
    supplier?: string;
    row: Omit<DeliveryRow, 'medicineId'>;
  }
): Promise<{ medicineId: number }> {
  assertCan(actor, 'stock.manage');
  return db.transaction(async (tx) => {
    await waitForSameForm(tx, requestId);
    const [earlier] = await tx
      .select({ medicineId: medicineBatches.medicineId })
      .from(stockMovements)
      .innerJoin(medicineBatches, eq(medicineBatches.id, stockMovements.batchId))
      .where(eq(stockMovements.requestId, requestId))
      .limit(1);
    if (earlier) return earlier;

    const { medicineId } = await saveMedicine(tx, actor, medicine);
    try {
      await receiveStock(tx, actor, {
        ...{ requestId, supplier },
        rows: [{ ...row, medicineId }],
      });
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      throw new ValidationError(error.message, error.field?.replace('rows.0.', ''));
    }
    return { medicineId };
  });
}

/** What an earlier submit of the same form added, if any, in the order of its rows. */
async function findDelivery(
  tx: Db,
  requestId: string,
  rows: DeliveryRow[]
): Promise<AddedStock[] | null> {
  const saved: AddedStock[] = await tx
    .select({
      medicineId: medicines.id,
      medicineName: medicines.name,
      unit: medicines.unit,
      batchId: medicineBatches.id,
      batchNo: medicineBatches.batchNo,
      units: stockMovements.qtyDelta,
    })
    .from(stockMovements)
    .innerJoin(medicineBatches, eq(medicineBatches.id, stockMovements.batchId))
    .innerJoin(medicines, eq(medicines.id, medicineBatches.medicineId))
    .where(eq(stockMovements.requestId, requestId));
  if (saved.length === 0) return null;
  // Each row takes its own, because two rows can be equal.
  const inRowOrder = rows.flatMap((row) => {
    const at = saved.findIndex(
      ({ medicineId, batchNo, units }) =>
        medicineId === row.medicineId &&
        batchNo === row.batchNo &&
        units === row.packs * row.packSize
    );
    return at < 0 ? [] : saved.splice(at, 1);
  });
  if (saved.length > 0 || inRowOrder.length < rows.length) {
    throw new ConflictError(
      'This delivery was already saved, before your last change. Check the stock of these medicines, then open "Add stock" again for what is missing.'
    );
  }
  return inRowOrder;
}

function checkedRow(row: DeliveryRow, index: number): DeliveryRow {
  const { mfgDate, packs, packSize } = row;
  const batchNo = row.batchNo.trim().toUpperCase();
  const refuse = (field: string, message: string) => {
    throw new ValidationError(message, `rows.${index}.${field}`);
  };
  if (!batchNo) refuse('batchNo', 'Enter the batch number.');
  if (row.expiry < istDate()) refuse('expiry', 'This stock has already expired.');
  const mfgProblem = mfgDate && mfgDateProblem(mfgDate, row.expiry);
  if (mfgProblem) refuse('mfgDate', mfgProblem);
  if (!isWholeBetween(packSize, 1, 9999)) {
    refuse('packSize', 'Enter a number from 1 to 9999.');
  }
  if (!isWholeBetween(row.packMrpPaise, 1, Number.MAX_SAFE_INTEGER)) {
    refuse('packMrp', 'Enter an amount above zero.');
  }
  if (!isWholeBetween(packs, 1, MAX_UNITS) || packs * packSize > MAX_UNITS) {
    refuse('packs', 'Check the number of packs.');
  }
  return { ...row, batchNo };
}

function mfgDateProblem(mfgDate: string, expiry: string): string | null {
  if (mfgDate > expiry) return 'The manufacturing date is after the expiry.';
  // The first day of a month is after today only when the month is.
  if (mfgDate > istDate()) return 'The manufacturing date is in the future.';
  return null;
}

async function addToBatch(
  tx: Db,
  actor: Actor,
  {
    requestId,
    units,
    index,
    ...row
  }: DeliveryRow & {
    requestId: string;
    supplier: string | null;
    units: number;
    index: number;
  }
): Promise<number> {
  const { medicineId, batchNo, mfgDate, expiry, packSize, packMrpPaise, supplier } = row;
  const [batch] = await tx
    .insert(medicineBatches)
    .values({
      ...{ medicineId, batchNo, mfgDate, expiry, packSize, packMrpPaise, supplier },
      qtyOnHand: units,
      receivedOn: istDate(),
      createdBy: actor.id,
    })
    // Also a batch that another delivery has just made.
    .onConflictDoUpdate({
      target: [medicineBatches.medicineId, medicineBatches.batchNo],
      set: {
        qtyOnHand: sql`${medicineBatches.qtyOnHand} + excluded.qty_on_hand`,
        // Not beside another expiry, which is refused below and may be the earlier one.
        mfgDate: sql`coalesce(${medicineBatches.mfgDate},
          case when ${medicineBatches.expiry} = excluded.expiry then excluded.mfg_date end)`,
      },
    })
    .returning();
  // The transaction ends with this error, and with it the stock just added.
  const differs = (field: string, known: string) => {
    throw new ValidationError(
      `Batch ${batchNo} is already in stock with ${known}. Check the pack.`,
      `rows.${index}.${field}`
    );
  };
  if (batch!.expiry !== expiry) {
    differs('expiry', `expiry ${formatExpiry(batch!.expiry)}`);
  }
  if (mfgDate !== null && batch!.mfgDate !== mfgDate) {
    differs('mfgDate', `manufacturing date ${formatExpiry(batch!.mfgDate!)}`);
  }
  if (batch!.packSize !== packSize) {
    differs('packSize', `${batch!.packSize} in a pack`);
  }
  if (batch!.packMrpPaise !== packMrpPaise) {
    differs('packMrp', `MRP ${formatINR(batch!.packMrpPaise)}`);
  }
  await tx.insert(stockMovements).values({
    batchId: batch!.id,
    kind: 'stock_in',
    qtyDelta: units,
    requestId,
    createdBy: actor.id,
  });
  await logAudit(tx, actor, 'stock.receive', 'batch', batch!.id, {
    medicineId,
    batchNo,
    mfgDate,
    units,
    packSize,
    packMrpPaise,
  });
  return batch!.id;
}

// Corrections

/** For a batch that came in without it, or with a wrong one. */
export async function setBatchMfgDate(
  db: Db,
  actor: Actor,
  {
    batchId,
    mfgDate,
  }: {
    batchId: number;
    /** First day of the printed month, from `parseMfgMonth`. */
    mfgDate: string;
  }
): Promise<void> {
  assertCan(actor, 'stock.manage');
  await db.transaction(async (tx) => {
    const [batch] = await tx
      .select()
      .from(medicineBatches)
      .where(eq(medicineBatches.id, batchId))
      .for('no key update');
    if (!batch) throw new NotFoundError('Batch not found.');
    const problem = mfgDateProblem(mfgDate, batch.expiry);
    if (problem) throw new ValidationError(problem, 'mfgDate');
    if (batch.mfgDate === mfgDate) return;
    await tx
      .update(medicineBatches)
      .set({ mfgDate })
      .where(eq(medicineBatches.id, batchId));
    await logAudit(tx, actor, 'batch.update', 'batch', batchId, {
      from: { mfgDate: batch.mfgDate },
      to: { mfgDate },
    });
  });
}

/** Damage, a wrong count or an expired batch: units added, or taken out below zero. */
export async function adjustStock(
  db: Db,
  actor: Actor,
  input: {
    /** One per opened form: the same correction sent again is not made again. */
    requestId: string;
    batchId: number;
    qtyDelta: number;
    reason: string;
  }
): Promise<{ qtyOnHand: number }> {
  assertCan(actor, 'stock.manage');
  const { requestId, batchId, qtyDelta } = input;
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError('Write the reason.', 'reason');
  if (qtyDelta === 0 || !isWholeBetween(qtyDelta, -MAX_UNITS, MAX_UNITS)) {
    throw new ValidationError('Enter a number above zero.', 'qty');
  }
  return db.transaction(async (tx) => {
    const [batch] = await tx
      .select()
      .from(medicineBatches)
      .where(eq(medicineBatches.id, batchId))
      .for('no key update');
    if (!batch) throw new NotFoundError('Batch not found.');
    const [earlier] = await tx
      .select({ batchId: stockMovements.batchId, qtyDelta: stockMovements.qtyDelta })
      .from(stockMovements)
      .where(eq(stockMovements.requestId, requestId));
    if (earlier) {
      if (earlier.batchId === batchId && earlier.qtyDelta === qtyDelta) {
        return { qtyOnHand: batch.qtyOnHand };
      }
      throw new ConflictError(
        'This correction was already saved, before your last change. Reload the page and check the stock.'
      );
    }
    const qtyOnHand = batch.qtyOnHand + qtyDelta;
    if (qtyOnHand < 0) {
      throw new ValidationError(`This batch has only ${batch.qtyOnHand}.`, 'qty');
    }
    await tx
      .update(medicineBatches)
      .set({ qtyOnHand })
      .where(eq(medicineBatches.id, batchId));
    const [movement] = await tx
      .insert(stockMovements)
      .values({
        ...{ batchId, qtyDelta, reason, requestId },
        kind: 'adjust',
        createdBy: actor.id,
      })
      .returning({ id: stockMovements.id });
    await logAudit(tx, actor, 'stock.adjust', 'batch', batchId, {
      movementId: movement!.id,
      medicineId: batch.medicineId,
      qtyDelta,
    });
    return { qtyOnHand };
  });
}

function isWholeBetween(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

// Lists

export type ExpiringBatch = Pick<
  MedicineBatch,
  'id' | 'medicineId' | 'batchNo' | 'expiry' | 'qtyOnHand' | 'supplier'
> & { medicineName: string; unit: string; isExpired: boolean };

/** Batches in stock that expire within 90 days, and those that already have. */
export async function expiringSoon(db: Db, actor: Actor): Promise<ExpiringBatch[]> {
  assertCan(actor, 'stock.manage');
  const today = istDate();
  return db
    .select({
      id: medicineBatches.id,
      medicineId: medicineBatches.medicineId,
      batchNo: medicineBatches.batchNo,
      expiry: medicineBatches.expiry,
      qtyOnHand: medicineBatches.qtyOnHand,
      supplier: medicineBatches.supplier,
      medicineName: medicines.name,
      unit: medicines.unit,
      isExpired: sql<boolean>`${medicineBatches.expiry} < ${today}`,
    })
    .from(medicineBatches)
    .innerJoin(medicines, eq(medicines.id, medicineBatches.medicineId))
    .where(
      and(
        gt(medicineBatches.qtyOnHand, 0),
        lte(medicineBatches.expiry, sql`${today}::date + ${EXPIRING_DAYS}::int`)
      )
    )
    .orderBy(asc(medicineBatches.expiry), asc(medicines.name), asc(medicineBatches.id));
}

/** One sold batch of what was a Schedule H1 medicine on that day. A cancelled sale stays in the register. */
export type H1Sale = {
  id: number;
  soldAt: Date;
  billId: number;
  billNo: string;
  isCancelled: boolean;
  patientName: string;
  uhid: string;
  /** A doctor of the clinic, or the name and address that was typed. */
  prescriber: string | null;
  isClinicDoctor: boolean;
  medicine: string;
  unit: string;
  batchNo: string | null;
  qty: number;
};

/** Oldest first. Dates are days in India, both included. */
export async function h1Register(
  db: Db,
  actor: Actor,
  { fromDate, toDate }: { fromDate: string; toDate: string }
): Promise<H1Sale[]> {
  assertCan(actor, 'report.h1');
  return db
    .select({
      id: billItems.id,
      soldAt: bills.createdAt,
      billId: bills.id,
      billNo: bills.billNo,
      isCancelled: sql<boolean>`${bills.status} = 'cancelled'`,
      patientName: patients.name,
      uhid: patients.uhid,
      prescriber: sql<string | null>`coalesce(${bills.prescriberName}, ${doctors.name})`,
      isClinicDoctor: sql<boolean>`${bills.prescriberName} is null and ${bills.doctorId} is not null`,
      medicine: billItems.description,
      unit: medicines.unit,
      batchNo: billItems.batchNo,
      qty: billItems.qty,
    })
    .from(billItems)
    .innerJoin(bills, eq(bills.id, billItems.billId))
    .innerJoin(medicines, eq(medicines.id, billItems.medicineId))
    .innerJoin(patients, eq(patients.id, bills.patientId))
    .leftJoin(doctors, eq(doctors.id, bills.doctorId))
    .where(
      and(
        eq(billItems.scheduleH1, true),
        gte(bills.createdAt, istDayRange(fromDate).start),
        lt(bills.createdAt, istDayRange(toDate).end)
      )
    )
    .orderBy(asc(bills.createdAt), asc(billItems.id));
}
