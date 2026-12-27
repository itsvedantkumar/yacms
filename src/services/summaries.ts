import { and, asc, desc, eq, gte, isNotNull, isNull, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { admissions, dischargeSummaries, patients } from '@/db/schema';

/** Discharge summaries. The highest version of a stay is the one in use. */

const SIGNED_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type SummaryStay = {
  admissionId: number;
  ipNo: string;
  room: string | null;
  admittedAt: Date;
  patientName: string;
  uhid: string;
};
export type SummaryWork = {
  toSign: SummaryStay[];
  admitted: SummaryStay[];
  signed: (SummaryStay & { signedAt: Date })[];
};

/**
 * The stays of the doctor this login signs for: those whose summary waits for the signature
 * and those still open, the longest stay first, and what was signed in the last 30 days, the
 * latest first. Everyone else gets empty lists.
 */
export async function listSummaryWork(db: Db, actor: Actor): Promise<SummaryWork> {
  assertCan(actor, 'summary.read');
  const work: SummaryWork = { toSign: [], admitted: [], signed: [] };
  if (!actor.doctorId) return work;

  const latest = alias(dischargeSummaries, 'latest');
  const signedSince = new Date(Date.now() - SIGNED_DAYS * DAY_MS);
  const rows = await db
    .select({
      stay: {
        admissionId: admissions.id,
        ipNo: admissions.ipNo,
        room: admissions.room,
        admittedAt: admissions.admittedAt,
        patientName: patients.name,
        uhid: patients.uhid,
      },
      status: admissions.status,
      summaryId: dischargeSummaries.id,
      signedAt: dischargeSummaries.signedAt,
    })
    .from(admissions)
    .innerJoin(patients, eq(patients.id, admissions.patientId))
    .leftJoin(
      dischargeSummaries,
      and(
        eq(dischargeSummaries.admissionId, admissions.id),
        eq(
          dischargeSummaries.version,
          db
            .select({ version: latest.version })
            .from(latest)
            .where(eq(latest.admissionId, admissions.id))
            .orderBy(desc(latest.version))
            .limit(1)
        )
      )
    )
    .where(
      and(
        eq(admissions.doctorId, actor.doctorId),
        or(
          eq(admissions.status, 'admitted'),
          and(isNotNull(dischargeSummaries.id), isNull(dischargeSummaries.signedAt)),
          gte(dischargeSummaries.signedAt, signedSince)
        )
      )
    )
    .orderBy(asc(admissions.admittedAt), asc(admissions.id));

  for (const { stay, status, summaryId, signedAt } of rows) {
    if (summaryId !== null && signedAt === null) work.toSign.push(stay);
    if (status === 'admitted') work.admitted.push(stay);
    if (signedAt !== null && signedAt >= signedSince) {
      work.signed.push({ ...stay, signedAt });
    }
  }
  work.signed.sort((a, b) => b.signedAt.getTime() - a.signedAt.getTime());
  return work;
}
