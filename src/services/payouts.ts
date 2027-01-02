import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { doctors, payoutHeads, payoutSplitRows, users } from '@/db/schema';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/errors';
import { formatINR } from '@/domain/money';
import { stayTotals } from './admissions/views';
import { logAudit } from './audit';
import { lockAdmission } from './bills';

/*
 * How the money of a stay is shared out. For the screens only: nothing that makes a bill,
 * a paper, a shared link, a report or an answer to an assistant may call this.
 */

export type PayoutHead = typeof payoutHeads.$inferSelect;

/** In the order they were added. */
export async function listPayoutHeads(
  db: Db,
  actor: Actor,
  { activeOnly = false }: { activeOnly?: boolean } = {}
): Promise<PayoutHead[]> {
  assertCan(actor, 'payout.enter');
  return db
    .select()
    .from(payoutHeads)
    .where(activeOnly ? eq(payoutHeads.isActive, true) : undefined)
    .orderBy(asc(payoutHeads.id));
}

export async function createPayoutHead(
  db: Db,
  actor: Actor,
  { name, picksDoctor }: { name: string; picksDoctor: boolean }
): Promise<number> {
  assertCan(actor, 'settings.manage');
  return db.transaction(async (tx) => {
    await assertNameIsFree(tx, name);
    const [row] = await tx
      .insert(payoutHeads)
      .values({ name, picksDoctor })
      .returning({ id: payoutHeads.id });
    await logAudit(tx, actor, 'payout_head.create', 'payout_head', row!.id);
    return row!.id;
  });
}

/** Splits already saved show the new name, and keep the doctors they have. */
export async function updatePayoutHead(
  db: Db,
  actor: Actor,
  { headId, name, picksDoctor }: { headId: number; name: string; picksDoctor: boolean }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  await db.transaction(async (tx) => {
    await assertHeadExists(tx, headId);
    await assertNameIsFree(tx, name, headId);
    await tx
      .update(payoutHeads)
      .set({ name, picksDoctor })
      .where(eq(payoutHeads.id, headId));
    await logAudit(tx, actor, 'payout_head.update', 'payout_head', headId);
  });
}

export async function setPayoutHeadActive(
  db: Db,
  actor: Actor,
  { headId, isActive }: { headId: number; isActive: boolean }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  await db.transaction(async (tx) => {
    await assertHeadExists(tx, headId);
    await tx.update(payoutHeads).set({ isActive }).where(eq(payoutHeads.id, headId));
    const action = isActive ? 'payout_head.activate' : 'payout_head.deactivate';
    await logAudit(tx, actor, action, 'payout_head', headId);
  });
}

async function assertHeadExists(tx: Db, headId: number): Promise<void> {
  const [row] = await tx
    .select({ id: payoutHeads.id })
    .from(payoutHeads)
    .where(eq(payoutHeads.id, headId));
  if (!row) throw new NotFoundError('This head is not on the list.');
}

async function assertNameIsFree(tx: Db, name: string, exceptId?: number): Promise<void> {
  const [same] = await tx
    .select({ isActive: payoutHeads.isActive })
    .from(payoutHeads)
    .where(
      and(
        eq(sql`lower(${payoutHeads.name})`, name.toLowerCase()),
        exceptId === undefined ? undefined : ne(payoutHeads.id, exceptId)
      )
    );
  if (!same) return;
  throw new ValidationError(
    same.isActive
      ? 'This is already on the list.'
      : 'This was removed. Put it back instead.',
    'name'
  );
}

export type PayoutSplit = {
  admissionId: number;
  rows: {
    id: number;
    headId: number;
    headName: string;
    doctorId: number | null;
    doctorName: string | null;
    amountPaise: number;
  }[];
  rowsPaise: number;
  /** The total of the final bill, or the total so far of an open stay. */
  billPaise: number;
  isFinal: boolean;
  /** What is left for the clinic. Below zero, the rows have become more than the bill. */
  clinicPaise: number;
  savedByName: string;
  savedAt: Date;
};

/** The splits of these stays. A stay without one is not in the answer. */
export async function payoutSplits(
  db: Db,
  actor: Actor,
  admissionIds: number[]
): Promise<Map<number, PayoutSplit>> {
  assertCan(actor, 'payout.enter');
  const splits = new Map<number, PayoutSplit>();
  if (admissionIds.length === 0) return splits;
  const found = await db
    .select({
      admissionId: payoutSplitRows.admissionId,
      row: {
        id: payoutSplitRows.id,
        headId: payoutSplitRows.headId,
        headName: payoutHeads.name,
        doctorId: payoutSplitRows.doctorId,
        doctorName: sql<string | null>`${doctors.name}`,
        amountPaise: payoutSplitRows.amountPaise,
      },
      savedByName: users.fullName,
      savedAt: payoutSplitRows.createdAt,
    })
    .from(payoutSplitRows)
    .innerJoin(payoutHeads, eq(payoutHeads.id, payoutSplitRows.headId))
    .innerJoin(users, eq(users.id, payoutSplitRows.createdBy))
    .leftJoin(doctors, eq(doctors.id, payoutSplitRows.doctorId))
    .where(inArray(payoutSplitRows.admissionId, admissionIds))
    .orderBy(asc(payoutSplitRows.id));
  const totals = await stayTotals(db, [...new Set(found.map((one) => one.admissionId))]);
  for (const { admissionId, row, savedByName, savedAt } of found) {
    let split = splits.get(admissionId);
    if (!split) {
      const { paise: billPaise, isFinal } = totals.get(admissionId)!;
      split = {
        ...{ admissionId, rows: [], rowsPaise: 0, billPaise, isFinal },
        ...{ clinicPaise: billPaise, savedByName, savedAt },
      };
      splits.set(admissionId, split);
    }
    split.rows.push(row);
    split.rowsPaise += row.amountPaise;
    split.clinicPaise -= row.amountPaise;
  }
  return splits;
}

type RowInput = { headId: number; doctorId?: number | null; amountPaise: number };
type StoredRow = { headId: number; doctorId: number | null; amountPaise: number };

const MAX_ROWS = 20;

/** The first save is the desk's; a saved split is replaced by the owner only. */
export async function savePayoutSplit(
  db: Db,
  actor: Actor,
  { admissionId, rows }: { admissionId: number; rows: RowInput[] }
): Promise<void> {
  assertCan(actor, 'payout.enter');
  await db.transaction(async (tx) => {
    // So that of two first saves the second finds the rows of the first.
    await lockAdmission(tx, admissionId);
    const before = await storedRows(tx, admissionId);
    const isSaved = before.length > 0;
    if (isSaved && !can(actor, 'payout.change')) {
      throw new ForbiddenError('Only the owner can change a saved payout split.');
    }

    const after = await checkRows(tx, rows, before);
    const rowsPaise = sumOf(after);
    const { paise, isFinal } = (await stayTotals(tx, [admissionId])).get(admissionId)!;
    if (rowsPaise > paise) {
      throw new ValidationError(
        `The rows add up to ${formatINR(rowsPaise)}. That is more than the ${isFinal ? 'bill' : 'total so far'} of ${formatINR(paise)}.`
      );
    }

    const saved = { admissionId, createdBy: actor.id, createdAt: new Date() };
    if (isSaved) await deleteRows(tx, admissionId);
    await tx.insert(payoutSplitRows).values(after.map((row) => ({ ...row, ...saved })));
    const action = isSaved ? 'payout_split.update' : 'payout_split.create';
    await logAudit(tx, actor, action, 'admission', admissionId, {
      ...{ amountPaise: rowsPaise, count: after.length, rows: after },
      ...(isSaved && { fromPaise: sumOf(before), fromRows: before }),
    });
  });
}

export async function removePayoutSplit(
  db: Db,
  actor: Actor,
  { admissionId }: { admissionId: number }
): Promise<void> {
  assertCan(actor, 'payout.change');
  await db.transaction(async (tx) => {
    await lockAdmission(tx, admissionId);
    const before = await storedRows(tx, admissionId);
    if (before.length === 0) throw new ConflictError('This stay has no payout split.');
    await deleteRows(tx, admissionId);
    await logAudit(tx, actor, 'payout_split.remove', 'admission', admissionId, {
      ...{ fromPaise: sumOf(before), fromRows: before },
    });
  });
}

const storedRows = (tx: Db, admissionId: number): Promise<StoredRow[]> =>
  tx
    .select({
      headId: payoutSplitRows.headId,
      doctorId: payoutSplitRows.doctorId,
      amountPaise: payoutSplitRows.amountPaise,
    })
    .from(payoutSplitRows)
    .where(eq(payoutSplitRows.admissionId, admissionId))
    .orderBy(asc(payoutSplitRows.id));

const deleteRows = (tx: Db, admissionId: number) =>
  tx.delete(payoutSplitRows).where(eq(payoutSplitRows.admissionId, admissionId));

const sumOf = (rows: StoredRow[]) =>
  rows.reduce((sum, { amountPaise }) => sum + amountPaise, 0);

/**
 * The rows as they are stored, each error at the box it is about. A head or doctor that has
 * left its list may stay in a split that has it already.
 */
async function checkRows(
  tx: Db,
  rows: RowInput[],
  before: StoredRow[]
): Promise<StoredRow[]> {
  if (rows.length === 0) throw new ValidationError('Add at least one row.', 'rows');
  if (rows.length > MAX_ROWS) {
    throw new ValidationError(`Use at most ${MAX_ROWS} rows.`, 'rows');
  }
  for (const [i, { amountPaise }] of rows.entries()) {
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      throw new ValidationError('Enter an amount above zero.', `rows.${i}.amount`);
    }
  }

  const heads = new Map((await tx.select().from(payoutHeads)).map((h) => [h.id, h]));
  const activeDoctors = await tx
    .select({ id: doctors.id })
    .from(doctors)
    .where(eq(doctors.isActive, true));
  const doctorIds = new Set([
    ...activeDoctors.map(({ id }) => id),
    ...before.map(({ doctorId }) => doctorId),
  ]);
  const checked = rows.map(({ headId, doctorId, amountPaise }, i): StoredRow => {
    const head = heads.get(headId);
    if (!head || !(head.isActive || before.some((row) => row.headId === headId))) {
      const message = 'This head is no longer on the list.';
      throw new ValidationError(message, `rows.${i}.headId`);
    }
    if (!head.picksDoctor) return { headId, doctorId: null, amountPaise };
    if (!doctorId) throw new ValidationError('Choose the doctor.', `rows.${i}.doctorId`);
    if (!doctorIds.has(doctorId)) {
      const message = 'This doctor is no longer on the list.';
      throw new ValidationError(message, `rows.${i}.doctorId`);
    }
    return { headId, doctorId, amountPaise };
  });

  const seen = new Set<string>();
  for (const [i, { headId, doctorId }] of checked.entries()) {
    const key = `${headId} ${doctorId}`;
    if (seen.has(key)) {
      throw new ValidationError('This is in the split already.', `rows.${i}.headId`);
    }
    seen.add(key);
  }
  return checked;
}
