import { ne } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { type Actor, assertCan } from '@/auth/permissions';
import type { Db } from '@/db/client';
import { clinicSettings } from '@/db/schema';
import { assertNotPublicDemo } from '@/domain/demo';
import { ValidationError } from '@/domain/errors';
import { DEFAULT_REVIEW, DEFAULT_WELCOME, welcomeText } from '@/domain/messages';
import { changedFields, logAudit } from './audit';

/** Without `staffBilling`: saving a form opened earlier must not turn that back. */
export type ClinicDetails = Omit<
  typeof clinicSettings.$inferSelect,
  'id' | 'updatedAt' | 'staffBilling'
>;
const DETAILS = {
  clinicName: clinicSettings.clinicName,
  address: clinicSettings.address,
  phone: clinicSettings.phone,
  clinicGstin: clinicSettings.clinicGstin,
  registrationNo: clinicSettings.registrationNo,
  pharmacyName: clinicSettings.pharmacyName,
  pharmacyGstin: clinicSettings.pharmacyGstin,
  drugLicenceNo: clinicSettings.drugLicenceNo,
  uhidPrefix: clinicSettings.uhidPrefix,
  receiptFooter: clinicSettings.receiptFooter,
  ipdMedicinesExempt: clinicSettings.ipdMedicinesExempt,
  reviewUrl: clinicSettings.reviewUrl,
  welcomeMessage: clinicSettings.welcomeMessage,
  reviewMessage: clinicSettings.reviewMessage,
  summaryDiagnosisText: clinicSettings.summaryDiagnosisText,
  summaryTreatmentText: clinicSettings.summaryTreatmentText,
  summaryFollowUpText: clinicSettings.summaryFollowUpText,
} satisfies Record<keyof ClinicDetails, PgColumn>;

const MAX_MESSAGE = 600;
const MAX_SUMMARY_TEXT = 4000;

export async function getSettings(db: Db, actor: Actor): Promise<ClinicDetails> {
  assertCan(actor, 'settings.manage');
  return readDetails(db);
}

/** For the messages to patients. Checks no permission: the message services do. */
export async function getMessageSettings(db: Db) {
  const { clinicName, phone, reviewUrl, welcomeMessage, reviewMessage } =
    await readDetails(db);
  return {
    clinicName,
    phone,
    reviewUrl,
    welcomeMessage: welcomeText({ welcomeMessage, phone }),
    reviewMessage: reviewMessage ?? DEFAULT_REVIEW,
  };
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
    reviewUrl: cleanLink(input.reviewUrl),
    welcomeMessage: cleanMessage(input, 'welcomeMessage', DEFAULT_WELCOME),
    reviewMessage: cleanMessage(input, 'reviewMessage', DEFAULT_REVIEW),
    summaryDiagnosisText: cleanText(input, 'summaryDiagnosisText', MAX_SUMMARY_TEXT),
    summaryTreatmentText: cleanText(input, 'summaryTreatmentText', MAX_SUMMARY_TEXT),
    summaryFollowUpText: cleanText(input, 'summaryFollowUpText', MAX_SUMMARY_TEXT),
  };
  if (details.reviewMessage?.includes('{link}') === false) {
    throw new ValidationError('Put {link} where the review link goes.', 'reviewMessage');
  }
  for (const field of ['welcomeMessage', 'reviewMessage'] as const) {
    if (!details.phone && details[field]?.includes('{phone}')) {
      throw new ValidationError(
        'Enter the phone number of the clinic above, or take {phone} out of this text.',
        field
      );
    }
  }
  await db.transaction(async (tx) => {
    const changed = changedFields(await readDetails(tx), details);
    if (changed.length === 0) return;
    const [row] = await tx
      .update(clinicSettings)
      .set(details)
      .returning({ id: clinicSettings.id });
    await logAudit(tx, actor, 'settings.update', 'clinic_settings', row!.id, { changed });
  });
}

/** Whether the staff make bills and take payments in OPD, lab and pharmacy. */
export async function setStaffBilling(
  db: Db,
  actor: Actor,
  staffBilling: boolean
): Promise<void> {
  assertCan(actor, 'user.manage');
  assertNotPublicDemo();
  await db.transaction(async (tx) => {
    const [changed] = await tx
      .update(clinicSettings)
      .set({ staffBilling })
      .where(ne(clinicSettings.staffBilling, staffBilling))
      .returning({ id: clinicSettings.id });
    if (!changed) return;
    await logAudit(tx, actor, 'settings.staff_billing', 'clinic_settings', changed.id, {
      staffBilling,
    });
  });
}

async function readDetails(db: Db): Promise<ClinicDetails> {
  const [details] = await db.select(DETAILS).from(clinicSettings);
  return details!;
}

function cleanLink(typed: string | null): string | null {
  const link = typed?.trim();
  if (!link) return null;
  if (!/^https:\/\/\S+$/.test(link) || link.length > 300) {
    throw new ValidationError('Enter a link that starts with https://', 'reviewUrl');
  }
  return link;
}

type TextField = Exclude<keyof ClinicDetails, 'ipdMedicinesExempt'>;

/** The built-in text is not stored, so that a better one reaches every clinic. */
function cleanMessage(input: ClinicDetails, field: TextField, builtIn: string) {
  const text = cleanText(input, field, MAX_MESSAGE);
  return text === builtIn ? null : text;
}

function cleanText(input: ClinicDetails, field: TextField, max: number): string | null {
  const text = input[field]?.trim();
  if (!text) return null;
  if (text.length > max) {
    throw new ValidationError(`Use at most ${max} characters.`, field);
  }
  return text;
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
