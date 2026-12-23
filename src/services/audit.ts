import type { Db } from '@/db/client';
import { auditLog } from '@/db/schema';

/**
 * Pass the transaction that makes the change, so both are saved or neither is.
 * `detail` holds ids and amounts only, never names or passwords.
 */
export async function logAudit(
  tx: Db,
  actor: { id: number } | null,
  action: string,
  entity?: string,
  entityId?: number,
  detail: object = {}
): Promise<void> {
  await tx
    .insert(auditLog)
    .values({ userId: actor?.id, action, entity, entityId, detail });
}
