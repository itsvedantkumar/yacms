import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { services } from '@/db/schema';
import { NotFoundError, ValidationError } from '@/domain/errors';
import { logAudit } from './audit';

export type Service = typeof services.$inferSelect;
export type ServiceDept = Service['dept'];
type ServiceDetails = Pick<Service, 'name' | 'pricePaise'> &
  Partial<Pick<Service, 'gstRateBp' | 'sac' | 'isDoctorFee'>>;

/** One department's price list, by name. For the forms of every desk. */
export async function listServices(
  db: Db,
  actor: Actor,
  dept: ServiceDept,
  { activeOnly = false }: { activeOnly?: boolean } = {}
): Promise<Service[]> {
  assertCan(actor, 'patient.read'); // any desk
  return db
    .select()
    .from(services)
    .where(
      and(eq(services.dept, dept), activeOnly ? eq(services.isActive, true) : undefined)
    )
    .orderBy(asc(sql`lower(${services.name})`), asc(services.id));
}

export async function createService(
  db: Db,
  actor: Actor,
  { dept, ...details }: ServiceDetails & { dept: ServiceDept }
): Promise<number> {
  assertCan(actor, 'settings.manage');
  return db.transaction(async (tx) => {
    await assertNameIsFree(tx, dept, details.name);
    const [row] = await tx
      .insert(services)
      .values({ ...details, dept })
      .returning({ id: services.id });
    const { pricePaise } = details;
    await logAudit(tx, actor, 'service.create', 'service', row!.id, { dept, pricePaise });
    return row!.id;
  });
}

/** What is left out stays as it is. Bills already made keep their name and price. */
export async function updateService(
  db: Db,
  actor: Actor,
  { serviceId, ...details }: ServiceDetails & { serviceId: number }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  await db.transaction(async (tx) => {
    const { dept } = await findService(tx, serviceId);
    await assertNameIsFree(tx, dept, details.name, serviceId);
    await tx.update(services).set(details).where(eq(services.id, serviceId));
    const { pricePaise } = details;
    await logAudit(tx, actor, 'service.update', 'service', serviceId, { pricePaise });
  });
}

export async function setServiceActive(
  db: Db,
  actor: Actor,
  { serviceId, isActive }: { serviceId: number; isActive: boolean }
): Promise<void> {
  assertCan(actor, 'settings.manage');
  await db.transaction(async (tx) => {
    await findService(tx, serviceId);
    await tx.update(services).set({ isActive }).where(eq(services.id, serviceId));
    const action = isActive ? 'service.activate' : 'service.deactivate';
    await logAudit(tx, actor, action, 'service', serviceId);
  });
}

async function findService(tx: Db, serviceId: number): Promise<Service> {
  const [row] = await tx.select().from(services).where(eq(services.id, serviceId));
  if (!row) throw new NotFoundError('This item is not on the price list.');
  return row;
}

async function assertNameIsFree(
  tx: Db,
  dept: ServiceDept,
  name: string,
  exceptId?: number
): Promise<void> {
  const [same] = await tx
    .select({ isActive: services.isActive })
    .from(services)
    .where(
      and(
        eq(services.dept, dept),
        eq(sql`lower(${services.name})`, name.toLowerCase()),
        exceptId === undefined ? undefined : ne(services.id, exceptId)
      )
    );
  if (!same) return;
  throw new ValidationError(
    same.isActive
      ? 'This is already on the list.'
      : 'This was taken off the list. Put it back instead.',
    'name'
  );
}
