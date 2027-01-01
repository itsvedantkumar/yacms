'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { clientInfo } from '@/auth/client-info';
import { dischargeType } from '@/db/schema';
import { idSchema } from '@/domain/form-schemas';
import { reopenSummary, saveSummaryDraft, signSummary } from '@/services/summaries';

/** The shape only: how long a text may be and what may be empty, the service says. */
const draftSchema = z.object({
  admissionId: idSchema,
  revision: z.number().int().positive().nullable(),
  dischargeDate: z.iso.date('Enter the date of discharge.').nullable(),
  // No message of its own: a form from before this box is asked to reload.
  dischargeType: z.enum(dischargeType.enumValues).nullable(),
  vitals: z.object({
    temperature: z.string().optional(),
    pulse: z.string().optional(),
    bp: z.string().optional(),
    respiratoryRate: z.string().optional(),
    spo2: z.string().optional(),
  }),
  diagnosis: z.string(),
  treatment: z.string(),
  medicines: z.array(
    z.object({ name: z.string(), dose: z.string(), when: z.string(), days: z.string() })
  ),
  followUp: z.string(),
});
export type SummaryInput = z.input<typeof draftSchema>;

export const saveDraft = authedAction(
  'summary.write',
  draftSchema,
  async ({ db, actor, input: { admissionId, revision, ...content } }) => {
    const saved = await saveSummaryDraft(db, actor, { admissionId, revision, content });
    refresh();
    return { data: { revision: saved.revision } };
  }
);

export const sign = authedAction(
  'summary.sign',
  draftSchema.extend({ password: z.string().max(128, 'The password is wrong.') }),
  async ({ db, actor, input: { admissionId, revision, password, ...content } }) => {
    const draft = { admissionId, revision, content };
    await signSummary(db, actor, { ...draft, password }, await clientInfo());
    refresh();
  }
);

export const correctSummary = authedAction(
  'summary.sign',
  z.object({ admissionId: idSchema }),
  async ({ db, actor, input }) => {
    await reopenSummary(db, actor, input);
    // Without the version of the paper in the address.
    redirect(`/ipd/${input.admissionId}/summary`);
  }
);
