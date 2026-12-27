import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { clinicSettings } from '@/db/schema';
import { assertNotPublicDemo } from '@/domain/demo';
import { ValidationError } from '@/domain/errors';
import { logAudit } from './audit';

/** What the form "Clinic details" has a box for. */
export type ClinicDetails = Omit<
  typeof clinicSettings.$inferSelect,
  | 'id'
  | 'updatedAt'
  | 'staffBilling'
  | 'reviewUrl'
  | 'welcomeMessage'
  | 'reviewMessage'
  | 'summaryDiagnosisText'
  | 'summaryTreatmentText'
  | 'summaryFollowUpText'
>;

export async function getSettings(db: Db, actor: Actor): Promise<ClinicDetails> {
  assertCan(actor, 'settings.manage');
  return readRow(db);
}

/** Bills already made keep the title and GST number they were made with. */
export async function updateSettings(
  db: Db,
  actor: Actor,
  input: ClinicDetails
): Promise<void> {
  assertCan(actor, 'settings.manage');
  assertNotPublicDemo();
  const details: ClinicDetails = {
    ...input,
    clinicGstin: cleanGstin(input.clinicGstin, 'clinicGstin'),
    pharmacyGstin: cleanGstin(input.pharmacyGstin, 'pharmacyGstin'),
    uhidPrefix: cleanPrefix(input.uhidPrefix),
  };
  await db.transaction(async (tx) => {
    const current = await readRow(tx);
    const fields = Object.keys(details) as (keyof ClinicDetails)[];
    const changed = fields.filter((field) => details[field] !== current[field]);
    if (changed.length === 0) return;
    await tx.update(clinicSettings).set(details);
    await logAudit(tx, actor, 'settings.update', 'clinic_settings', current.id, {
      changed,
    });
  });
}

async function readRow(db: Db) {
  const [row] = await db.select().from(clinicSettings);
  return row!;
}

function cleanPrefix(typed: string): string {
  const prefix = typed.trim().toUpperCase();
  if (!/^[A-Z]{2,5}$/.test(prefix)) {
    throw new ValidationError('Use 2 to 5 letters, without numbers.', 'uhidPrefix');
  }
  return prefix;
}

/** State code, PAN, a running character, Z and a check character. */
const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function cleanGstin(typed: string | null, field: string): string | null {
  const gstin = typed?.replace(/\s/g, '').toUpperCase();
  if (!gstin) return null;
  if (!GSTIN_PATTERN.test(gstin)) {
    throw new ValidationError(
      'A GST number has 15 letters and numbers, like 27AAPFU0939F1ZV.',
      field
    );
  }
  if (gstin.at(-1) !== checkCharacter(gstin.slice(0, 14))) {
    throw new ValidationError(
      'This GST number has a typing mistake. Compare it with the certificate.',
      field
    );
  }
  return gstin;
}

/** The last character of a GST number is worked out from the others. */
function checkCharacter(first14: string): string {
  let sum = 0;
  [...first14].forEach((character, i) => {
    const product = parseInt(character, 36) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  });
  return ((36 - (sum % 36)) % 36).toString(36).toUpperCase();
}
