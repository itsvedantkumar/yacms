import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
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

/** A link that shows this one bill without a login, for 30 days. */
export async function createShareLink(
  db: Db,
  actor: Actor,
  billId: number
): Promise<{ url: string }> {
  const [bill] = await db
    .select({ type: bills.type })
    .from(bills)
    .where(eq(bills.id, billId));
  if (!bill) throw new NotFoundError('Bill not found.');
  assertCan(actor, `bill.read.${bill.type}`);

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

/** For the public receipt page: no login, so the token is the only key. */
export async function getSharedBill(
  db: Db,
  token: string
): Promise<BillView | 'expired' | null> {
  const [link] = await db
    .select()
    .from(shareLinks)
    .where(eq(shareLinks.tokenHash, hashToken(token)));
  if (!link) return null;
  if (link.expiresAt <= new Date()) return 'expired';
  return loadBill(db, link.billId);
}
