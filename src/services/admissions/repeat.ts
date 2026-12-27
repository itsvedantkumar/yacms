import { and, asc, eq, isNull } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissionCharges, doctors, services } from '@/db/schema';
import { istDate } from '@/domain/dates';
import { ConflictError, ValidationError } from '@/domain/errors';
import { logAudit } from '../audit';
import { lockOpenStay } from './admit';
import { pricedItem } from './charges';

/** The charges of the last day before today, at the prices of today. */
export type LastDay = {
  /** `YYYY-MM-DD` */
  day: string;
  /** The newest charge of the stay. It goes back with the ticks, see `repeatCharges`. */
  newestChargeId: number;
  items: {
    chargeId: number;
    description: string;
    qty: number;
    unitPricePaise: number;
    amountPaise: number;
    isAddedToday: boolean;
    /** Why this one cannot be added again from the list. */
    problem: string | null;
  }[];
};

/** Null when nothing was charged before today. */
export async function lastDayCharges(
  db: Db,
  actor: Actor,
  admissionId: number
): Promise<LastDay | null> {
  assertCan(actor, 'admission.manage');
  const last = await loadLastDay(db, admissionId);
  return (
    last && {
      ...last,
      items: last.items.map(({ values, ...rest }) => ({
        ...rest,
        description: values.description,
        qty: values.qty,
        unitPricePaise: values.unitPricePaise,
        amountPaise: values.qty * values.unitPricePaise,
      })),
    }
  );
}

/**
 * Puts the ticked charges of the last day on the account again, dated today. Refused
 * when a charge was added after the list was shown, so that neither a double click nor
 * two people at once can add them twice.
 */
export async function repeatCharges(
  db: Db,
  actor: Actor,
  input: { admissionId: number; newestChargeId: number; chargeIds: number[] }
): Promise<{ count: number; amountPaise: number }> {
  assertCan(actor, 'admission.manage');
  const { admissionId } = input;
  const ticked = new Set(input.chargeIds);
  if (ticked.size === 0) throw new ValidationError('Tick at least one charge.');

  return db.transaction(async (tx) => {
    await lockOpenStay(tx, admissionId);
    const last = await loadLastDay(tx, admissionId);
    const items = (last?.items ?? []).filter(
      ({ chargeId, problem }) => ticked.has(chargeId) && !problem
    );
    if (last?.newestChargeId !== input.newestChargeId || items.length < ticked.size) {
      throw new ConflictError(
        'The charges of this stay were changed meanwhile. Nothing was added. Check the list and try again.'
      );
    }
    await tx.insert(admissionCharges).values(
      items.map(({ values }) => ({
        ...values,
        admissionId,
        chargedOn: istDate(),
        createdBy: actor.id,
      }))
    );
    await logAudit(tx, actor, 'charge.repeat', 'admission', admissionId, {
      count: items.length,
    });
    return {
      count: items.length,
      amountPaise: items.reduce(
        (sum, { values }) => sum + values.qty * values.unitPricePaise,
        0
      ),
    };
  });
}

async function loadLastDay(db: Db, admissionId: number) {
  const rows = await db
    .select({ charge: admissionCharges, service: services, doctor: doctors })
    .from(admissionCharges)
    .leftJoin(services, eq(services.id, admissionCharges.serviceId))
    .leftJoin(doctors, eq(doctors.id, admissionCharges.doctorId))
    .where(
      and(
        eq(admissionCharges.admissionId, admissionId),
        isNull(admissionCharges.removedAt)
      )
    )
    .orderBy(asc(admissionCharges.id));
  const today = istDate();
  const day = rows
    .map(({ charge }) => charge.chargedOn)
    .filter((chargedOn) => chargedOn < today)
    .sort()
    .at(-1);
  if (!day) return null;

  // Each charge of today stands for one of that day: of two alike, one may be left.
  const addedToday = rows
    .filter(({ charge }) => charge.chargedOn === today)
    .map(({ charge }) => sameness(charge));
  return {
    day,
    newestChargeId: rows.at(-1)!.charge.id,
    items: rows
      .filter(({ charge }) => charge.chargedOn === day)
      .map(({ charge, service, doctor }) => {
        const found = addedToday.indexOf(sameness(charge));
        if (found >= 0) addedToday.splice(found, 1);
        const isAddedToday = found >= 0;
        const { id: chargeId, qty, description, unitPricePaise, gstRateBp } = charge;
        const asBefore = { qty, description, unitPricePaise, gstRateBp };
        // "Other item" is on no price list.
        if (!service) return { chargeId, isAddedToday, problem: null, values: asBefore };
        const problem = !service.isActive
          ? 'No longer on the price list.'
          : service.isDoctorFee && !doctor?.isActive
            ? 'Add this one by hand and choose the doctor.'
            : null;
        const values = problem ? asBefore : pricedItem(service, qty, doctor);
        return { chargeId, isAddedToday, problem, values };
      }),
  };
}

const sameness = (charge: typeof admissionCharges.$inferSelect) =>
  charge.serviceId === null
    ? charge.description
    : `${charge.serviceId}/${charge.doctorId}`;
