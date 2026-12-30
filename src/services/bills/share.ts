import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { bills, shareLinks } from '@/db/schema';
import { appUrl } from '@/domain/app-url';
import { NotFoundError } from '@/domain/errors';
import { logAudit } from '../audit';
import { type BillView, loadBill } from './views';

const LINK_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/** Whoever may read a bill may share it, and end that again. */
async function assertMayShare(db: Db, actor: Actor, billId: number): Promise<void> {
  const [bill] = await db
    .select({ type: bills.type })
    .from(bills)
    .where(eq(bills.id, billId));
  if (!bill) throw new NotFoundError('Bill not found.');
  assertCan(actor, `bill.read.${bill.type}`);
}

/** A link that shows this one bill without a login, for 30 days. */
export async function createShareLink(
  db: Db,
  actor: Actor,
  billId: number
): Promise<{ url: string }> {
  await assertMayShare(db, actor, billId);

  const token = randomBytes(32).toString('base64url');
  const createdAt = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(shareLinks).values({
      billId,
      tokenHash: hashToken(token),
      createdBy: actor.id,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + LINK_LIFETIME_MS),
    });
    await logAudit(tx, actor, 'share_link.create', 'bill', billId);
  });
  return { url: `${appUrl()}/r/${token}` };
}

const workingLinks = (billId: number, now: Date) =>
  and(eq(shareLinks.billId, billId), gt(shareLinks.expiresAt, now));

/** Whether anyone can open this bill through a link now. */
export async function hasShareLinks(
  db: Db,
  actor: Actor,
  billId: number
): Promise<boolean> {
  await assertMayShare(db, actor, billId);
  return (await db.$count(shareLinks, workingLinks(billId, new Date()))) > 0;
}

/** Ends every link to this bill at once, for one that went to the wrong person. */
export async function turnOffShareLinks(
  db: Db,
  actor: Actor,
  billId: number
): Promise<void> {
  await assertMayShare(db, actor, billId);
  const now = new Date();
  await db.transaction(async (tx) => {
    const ended = await tx
      .update(shareLinks)
      .set({ expiresAt: now })
      .where(workingLinks(billId, now))
      .returning({ id: shareLinks.id });
    if (ended.length > 0) await logAudit(tx, actor, 'share_link.revoke', 'bill', billId);
  });
}

/** For the public receipt page: no login, so the token is the only key. */
export async function getSharedBill(
  db: Db,
  token: string
): Promise<BillView | 'expired' | null> {
  // Strangers try addresses: one that cannot be a link does not wake the database.
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [link] = await db
    .select()
    .from(shareLinks)
    .where(eq(shareLinks.tokenHash, hashToken(token)));
  if (!link) return null;
  if (link.expiresAt <= new Date()) return 'expired';
  return loadBill(db, link.billId);
}
