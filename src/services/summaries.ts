import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { isOpenDemo } from '@/auth/demo-login';
import { attemptSucceeded, startAttempt } from '@/auth/login';
import { verifyPassword } from '@/auth/password';
import { type Actor, assertCan, can } from '@/auth/permissions';
import type { Client } from '@/auth/session';
import type { Db } from '@/db/client';
import {
  admissions,
  clinicSettings,
  dischargeSummaries,
  doctors,
  patients,
  users,
} from '@/db/schema';
import { istDate } from '@/domain/dates';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '@/domain/errors';
import { checkDraft, signingProblems, type SummaryContent } from '@/domain/summary';
import { logAudit } from './audit';
import { loadSeller, lockAdmission } from './bills';
import { type PatientSummary, patientSummary, type Seller } from './bills/views';

/** Discharge summaries. The highest version of a stay is the one in use. */

const SIGNED_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type SummaryStay = {
  admissionId: number;
  ipNo: string;
  room: string | null;
  admittedAt: Date;
  patientId: number;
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
        patientId: patients.id,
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

type Summary = typeof dischargeSummaries.$inferSelect;
type Stay = typeof admissions.$inferSelect;

/** Who signed, as the list of doctors had it at that moment. */
export type Signature = {
  name: string;
  qualification: string | null;
  registrationNo: string | null;
  at: Date;
};
/** Of a signed version, `patient`, `doctor` and `seller` are what they were when it was signed. */
export type SummaryView = {
  admission: Pick<Stay, 'id' | 'ipNo' | 'room' | 'admittedAt' | 'dischargedAt'>;
  patient: PatientSummary;
  /** Of the stay. An owner may have signed instead. */
  doctor: { name: string; qualification: string | null };
  version: number;
  /** Goes back with the next save. Null while nothing is saved. */
  revision: number | null;
  content: SummaryContent;
  /** Null: a draft, which is never shown as a paper. */
  signature: Signature | null;
  /** The version in use, when this is an earlier one. */
  replacedBy: { version: number; isSigned: boolean } | null;
  /** The versions before this one, the latest first. */
  earlier: { version: number; name: string; at: Date }[];
  /** Whose name this login signs with. */
  signer: { name: string; qualification: string | null } | null;
  /** Whether signing asks for the password: always, but in the open demo. */
  needsPassword: boolean;
  /** Whether this login may open the signed summary again. */
  canCorrect: boolean;
  seller: Seller;
};

/** The summary in use, or a new one that is not saved yet; `version`: a signed one. */
export async function getSummary(
  db: Db,
  actor: Actor,
  admissionId: number,
  version?: number
): Promise<SummaryView> {
  assertCan(actor, 'summary.read');
  const { admission, patient, doctor } = await findStay(db, actor, admissionId);
  const versions = await db
    .select()
    .from(dischargeSummaries)
    .where(eq(dischargeSummaries.admissionId, admissionId))
    .orderBy(desc(dischargeSummaries.version));
  const [newest] = versions;
  const shown =
    version === undefined
      ? newest
      : versions.find((summary) => summary.version === version && summary.signedAt);
  if (version !== undefined && !shown) throw new NotFoundError(STAY_NOT_FOUND);

  const isReplaced = shown !== newest;
  const signer = can(actor, 'summary.sign') ? await findSigner(db, actor) : undefined;
  return {
    admission,
    // The columns are empty in a draft, and in what was signed before there were any.
    patient: {
      ...patient,
      name: shown?.patientName ?? patient.name,
      sex: shown?.patientSex ?? patient.sex,
      dob: shown?.patientDob ?? patient.dob,
    },
    doctor: shown?.doctorName
      ? { name: shown.doctorName, qualification: shown.doctorQualification }
      : doctor,
    version: shown?.version ?? 1,
    revision: shown?.revision ?? null,
    content: shown ? contentOf(shown, admission) : await startOf(db, admission),
    signature: shown ? signatureOf(shown) : null,
    replacedBy: isReplaced
      ? { version: newest!.version, isSigned: newest!.signedAt !== null }
      : null,
    earlier: versions
      .filter(({ version }) => shown !== undefined && version < shown.version)
      .map(({ version, signerName, signedAt }) => ({
        // Only a signed version is ever followed by another.
        ...{ version, name: signerName!, at: signedAt! },
      })),
    signer: signer
      ? { name: signer.doctor.name, qualification: signer.doctor.qualification }
      : null,
    needsPassword: !(await isOpenDemo(db)),
    canCorrect:
      shown !== undefined &&
      shown.signedAt !== null &&
      !isReplaced &&
      mayCorrect(actor, shown),
    seller: shown?.seller ?? (await loadSeller(db, null)),
  };
}

/** Of those stays that this login may see. */
export async function summaryStates(
  db: Db,
  actor: Actor,
  admissionIds: number[]
): Promise<Map<number, 'none' | 'draft' | 'signed'>> {
  assertCan(actor, 'summary.read');
  const rows = await db
    .selectDistinctOn([admissions.id], {
      id: admissions.id,
      doctorId: admissions.doctorId,
      summaryId: dischargeSummaries.id,
      signedAt: dischargeSummaries.signedAt,
    })
    .from(admissions)
    .leftJoin(dischargeSummaries, eq(dischargeSummaries.admissionId, admissions.id))
    .where(inArray(admissions.id, admissionIds))
    .orderBy(admissions.id, desc(dischargeSummaries.version));
  return new Map(
    rows
      .filter((stay) => maySee(actor, stay))
      .map(({ id, summaryId, signedAt }) => [
        id,
        summaryId === null ? 'none' : signedAt === null ? 'draft' : 'signed',
      ])
  );
}

type DraftInput = {
  admissionId: number;
  /** Of the summary as it was opened; null when there was none. */
  revision: number | null;
  content: SummaryContent;
};

/** Refused when someone else saved, signed or reopened it since it was opened. */
export async function saveSummaryDraft(
  db: Db,
  actor: Actor,
  input: DraftInput
): Promise<{ version: number; revision: number }> {
  assertCan(actor, 'summary.write');
  const { admissionId, revision } = input;
  return db.transaction(async (tx) => {
    const stay = await lockStay(tx, actor, admissionId);
    const content = checkDraft(input.content, istDate(stay.admittedAt));
    const before = await newestToChange(tx, admissionId, revision);
    return writeSummary(tx, actor, admissionId, before, content);
  });
}

/**
 * Saves what stands in the boxes and signs it, both or neither. The password is asked each
 * time, because the computer may have been left signed in.
 */
export async function signSummary(
  db: Db,
  actor: Actor,
  input: DraftInput & { password: string },
  client: Client
): Promise<{ version: number }> {
  assertCan(actor, 'summary.sign');
  const { admissionId, revision, password } = input;
  const signer = await findSigner(db, actor);
  if (!signer) throw new ForbiddenError(NOT_LINKED);
  const { admission } = await findStay(db, actor, admissionId);
  const admittedOn = istDate(admission.admittedAt);
  const [problem] = Object.entries(signingProblems(input.content, admittedOn, istDate()));
  if (problem) throw new ValidationError(problem[1], problem[0]);
  const content = checkDraft(input.content, admittedOn);
  if (!(await isOpenDemo(db))) {
    await checkPassword(db, actor, signer, { admissionId, password, client });
  }

  return db.transaction(async (tx) => {
    await lockStay(tx, actor, admissionId);
    const before = await newestToChange(tx, admissionId, revision);
    // Read again: the owner may have changed the login since the password was checked.
    const current = await findSigner(tx, actor);
    if (current?.passwordHash !== signer.passwordHash) throw wrongPassword();
    const { name, qualification, registrationNo } = current.doctor;
    // For the same reason not those of the stay as it was found above.
    const { patient, doctor } = await findStay(tx, actor, admissionId);
    const { version } = await writeSummary(tx, actor, admissionId, before, content, {
      signedBy: actor.id,
      signedAt: new Date(),
      signerName: name,
      signerQualification: qualification,
      signerRegistrationNo: registrationNo,
      patientName: patient.name,
      patientSex: patient.sex,
      patientDob: patient.dob,
      doctorName: doctor.name,
      doctorQualification: doctor.qualification,
      seller: await loadSeller(tx, null),
    });
    await logAudit(tx, actor, 'summary.sign', 'admission', admissionId, { version });
    return { version };
  });
}

/** Starts a new version with the same content. The signed one stays as it is. */
export async function reopenSummary(
  db: Db,
  actor: Actor,
  { admissionId }: { admissionId: number }
): Promise<{ version: number }> {
  assertCan(actor, 'summary.sign');
  return db.transaction(async (tx) => {
    await lockStay(tx, actor, admissionId);
    const signed = await findNewest(tx, admissionId);
    if (!signed) throw new NotFoundError(STAY_NOT_FOUND);
    if (!signed.signedAt) throw new ConflictError('This summary is already open.');
    if (!mayCorrect(actor, signed)) {
      throw new ForbiddenError(
        `Only ${signed.signerName} or an owner can correct this summary.`
      );
    }
    const { dischargeDate, dischargeType, vitals, diagnosis, treatment } = signed;
    const { medicines, followUp } = signed;
    const version = signed.version + 1;
    await tx.insert(dischargeSummaries).values({
      ...{ admissionId, version, createdBy: actor.id, updatedBy: actor.id },
      ...{ dischargeDate, dischargeType, vitals, diagnosis, treatment },
      ...{ medicines, followUp },
      // Goes on counting, so that a page opened before the signature cannot save here.
      revision: signed.revision + 1,
    });
    await logAudit(tx, actor, 'summary.reopen', 'admission', admissionId, { version });
    return { version };
  });
}

/** The same for a stay of another doctor, so that its number tells nothing. */
const STAY_NOT_FOUND = 'Admission not found.';
const NOT_LINKED =
  'Your login is not linked to a doctor. The owner sets this in Settings, Staff.';
const wrongPassword = () => new ValidationError('The password is wrong.', 'password');

const maySee = (actor: Actor, stay: Pick<Stay, 'doctorId'>) =>
  actor.role !== 'doctor' || stay.doctorId === actor.doctorId;
const mayCorrect = (actor: Actor, signed: Pick<Summary, 'signedBy'>) =>
  actor.role === 'owner' || (actor.role === 'doctor' && signed.signedBy === actor.id);

async function findStay(db: Db, actor: Actor, admissionId: number) {
  const [stay] = await db
    .select({
      admission: admissions,
      patient: patientSummary,
      doctor: { name: doctors.name, qualification: doctors.qualification },
    })
    .from(admissions)
    .innerJoin(patients, eq(patients.id, admissions.patientId))
    .innerJoin(doctors, eq(doctors.id, admissions.doctorId))
    .where(eq(admissions.id, admissionId));
  if (!stay || !maySee(actor, stay.admission)) throw new NotFoundError(STAY_NOT_FOUND);
  return stay;
}

/** Whoever saves, signs or reopens the summary of a stay takes this lock first. */
async function lockStay(tx: Db, actor: Actor, admissionId: number) {
  const stay = await lockAdmission(tx, admissionId);
  if (!maySee(actor, stay)) throw new NotFoundError(STAY_NOT_FOUND);
  return stay;
}

async function findNewest(db: Db, admissionId: number): Promise<Summary | undefined> {
  const [newest] = await db
    .select()
    .from(dischargeSummaries)
    .where(eq(dischargeSummaries.admissionId, admissionId))
    .orderBy(desc(dischargeSummaries.version))
    .limit(1);
  return newest;
}

async function newestToChange(tx: Db, admissionId: number, revision: number | null) {
  const newest = await findNewest(tx, admissionId);
  if (newest?.signedAt) {
    throw new ConflictError(
      'This summary is signed. Use "Correct summary" to change it.'
    );
  }
  if ((newest?.revision ?? null) !== revision) {
    throw new ConflictError(
      'Someone else changed this summary. Reload the page to see it.'
    );
  }
  return newest;
}

async function writeSummary(
  tx: Db,
  actor: Actor,
  admissionId: number,
  before: Summary | undefined,
  content: SummaryContent,
  signature: Partial<Summary> = {}
): Promise<{ version: number; revision: number }> {
  const { version = 1, revision = 0 } = before ?? {};
  const after = { ...content, ...signature, revision: revision + 1, updatedBy: actor.id };
  if (before) {
    await tx
      .update(dischargeSummaries)
      .set(after)
      .where(eq(dischargeSummaries.id, before.id));
  } else {
    await tx
      .insert(dischargeSummaries)
      .values({ ...after, admissionId, version, createdBy: actor.id });
    await logAudit(tx, actor, 'summary.create', 'admission', admissionId, { version });
  }
  return { version, revision: revision + 1 };
}

type Signer = NonNullable<Awaited<ReturnType<typeof findSigner>>>;

/** This login and the doctor it signs for, while both are active. */
async function findSigner(db: Db, actor: Actor) {
  if (!actor.doctorId) return undefined;
  const [signer] = await db
    .select({
      username: users.username,
      passwordHash: users.passwordHash,
      doctor: {
        name: doctors.name,
        qualification: doctors.qualification,
        registrationNo: doctors.registrationNo,
      },
    })
    .from(users)
    .innerJoin(doctors, eq(doctors.id, users.doctorId))
    .where(
      and(
        eq(users.id, actor.id),
        eq(users.isActive, true),
        eq(doctors.id, actor.doctorId),
        eq(doctors.isActive, true)
      )
    );
  return signer;
}

/**
 * Wrong tries are limited as at sign-in, but counted apart from it, also by address: at a
 * clinic all logins share one, and mistakes at the one must not stop the other.
 */
async function checkPassword(
  db: Db,
  actor: Actor,
  { username, passwordHash }: Signer,
  input: { admissionId: number; password: string; client: Client }
): Promise<void> {
  const { admissionId, password, client } = input;
  const attemptId = await startAttempt(db, `sign:${username}`, `sign:${client.ip}`);
  if (await verifyPassword(password, passwordHash)) {
    await attemptSucceeded(db, attemptId);
    return;
  }
  const version = (await findNewest(db, admissionId))?.version ?? 1;
  await logAudit(db, actor, 'summary.sign_failed', 'admission', admissionId, { version });
  throw wrongPassword();
}

async function startOf(db: Db, { dischargedAt }: Stay): Promise<SummaryContent> {
  const [texts] = await db
    .select({
      diagnosis: clinicSettings.summaryDiagnosisText,
      treatment: clinicSettings.summaryTreatmentText,
      followUp: clinicSettings.summaryFollowUpText,
    })
    .from(clinicSettings);
  return {
    dischargeDate: dischargedAt && istDate(dischargedAt),
    dischargeType: null,
    vitals: {},
    diagnosis: texts!.diagnosis ?? '',
    treatment: texts!.treatment ?? '',
    medicines: [],
    followUp: texts!.followUp ?? '',
  };
}

function contentOf(summary: Summary, { dischargedAt }: Stay): SummaryContent {
  const { dischargeType, vitals, diagnosis, treatment, medicines, followUp } = summary;
  // A draft is often written before the patient is discharged.
  const day = dischargedAt && istDate(dischargedAt);
  const dischargeDate = summary.dischargeDate ?? day;
  return {
    ...{ dischargeDate, dischargeType, vitals, diagnosis, treatment },
    ...{ medicines, followUp },
  };
}

function signatureOf(summary: Summary): Signature | null {
  const { signerName, signerQualification, signerRegistrationNo, signedAt } = summary;
  if (!signedAt || !signerName) return null;
  return {
    name: signerName,
    qualification: signerQualification,
    registrationNo: signerRegistrationNo,
    at: signedAt,
  };
}
