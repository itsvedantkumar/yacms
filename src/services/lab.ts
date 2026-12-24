import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { billItems, bills, doctors, patients } from '@/db/schema';
import { ConflictError, NotFoundError } from '@/domain/errors';
import { type PatientSummary, patientSummary } from './bills/views';

export type LabStatus = NonNullable<(typeof bills.$inferSelect)['labStatus']>;

/** The step each status follows; nobody chooses `sample_pending`, a new bill has it. */
const STEP_BEFORE = {
  sample_taken: 'sample_pending',
  report_ready: 'sample_taken',
} as const satisfies Partial<Record<LabStatus, LabStatus>>;
export type LabStep = keyof typeof STEP_BEFORE;

export type LabJob = {
  /** Of the bill. */
  id: number;
  billNo: string;
  createdAt: Date;
  labStatus: Exclude<LabStatus, 'report_ready'>;
  /** Still to be paid at the counter; nothing on an IPD account. */
  balancePaise: number;
  paidPaise: number;
  tests: string[];
  referredBy: string | null;
  patient: PatientSummary;
};

/** Lab bills whose report is not ready yet, oldest first. */
export async function labWorklist(db: Db, actor: Actor): Promise<LabJob[]> {
  assertCan(actor, 'lab.status');
  return db
    .select({
      id: bills.id,
      billNo: bills.billNo,
      createdAt: bills.createdAt,
      labStatus: sql<LabJob['labStatus']>`${bills.labStatus}`,
      balancePaise: sql<number>`case when ${bills.onIpdAccount} then 0
        else ${bills.totalPaise} - ${bills.paidPaise} end`.mapWith(Number),
      paidPaise: bills.paidPaise,
      tests: sql<string[]>`array(select ${billItems.description} from ${billItems}
        where ${billItems.billId} = ${bills.id} order by ${billItems.lineNo})`,
      referredBy: sql<string | null>`coalesce(${doctors.name}, ${bills.prescriberName})`,
      patient: patientSummary,
    })
    .from(bills)
    .innerJoin(patients, eq(patients.id, bills.patientId))
    .leftJoin(doctors, eq(doctors.id, bills.doctorId))
    .where(
      and(
        eq(bills.type, 'lab'),
        eq(bills.status, 'issued'),
        ne(bills.labStatus, 'report_ready')
      )
    )
    .orderBy(asc(bills.createdAt), asc(bills.id));
}

/**
 * Moves a lab bill to its next step. The caller names the step, so a second click
 * repeats that step, which changes nothing, and never does the one after it.
 */
export async function setLabStatus(
  db: Db,
  actor: Actor,
  { billId, status }: { billId: number; status: LabStep }
): Promise<void> {
  assertCan(actor, 'lab.status');
  const isLabBill = and(eq(bills.id, billId), eq(bills.type, 'lab'));
  const moved = await db
    .update(bills)
    .set({ labStatus: status })
    .where(
      and(isLabBill, eq(bills.status, 'issued'), eq(bills.labStatus, STEP_BEFORE[status]))
    )
    .returning({ id: bills.id });
  if (moved.length > 0) return;

  const [bill] = await db
    .select({ status: bills.status, labStatus: bills.labStatus })
    .from(bills)
    .where(isLabBill);
  if (!bill) throw new NotFoundError('Lab bill not found.');
  if (bill.status === 'cancelled') throw new ConflictError('This bill was cancelled.');
  if (bill.labStatus !== status) {
    throw new ConflictError('Someone else has just changed this bill. Look at it again.');
  }
}
