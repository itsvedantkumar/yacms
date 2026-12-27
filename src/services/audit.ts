import type { Db } from '@/db/client';
import { auditLog } from '@/db/schema';

/**
 * Pass the transaction that makes the change, so both are saved or neither is.
 * `detail` holds ids, numbers, amounts, dates and the names of ch nged fields: never
 * names of people, what a field about them says, or passwords.
 */
export async function logAudit(
  tx: Db,
  actor: { id: number; assistantLinkId?: number } | null,
  action: string,
  entity?: string,
  entityId?: number,
  detail: object = {}
): Promise<void> {
  await tx.insert(auditLog).values({
    userId: actor?.id,
    assistantLinkId: actor?.assistantLinkId,
    ...{ action, entity, entityId, detail },
  });
}

/** The fields of a row that `after` gives another value, in the order of the table. */
export function changedFields<Row extends object>(
  before: Row,
  after: Partial<Row>
): (keyof Row)[] {
  const names = Object.keys(before) as (keyof Row)[];
  return names.filter((name) => name in after && after[name] !== before[name]);
}
