'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { textSchema } from '@/domain/form-schemas';
import { forgetPublicClinicName } from '@/services/clinic-name';
import { getSettings, updateSettings } from '@/services/settings';
import { checkboxSchema, optionalTextSchema } from '../form-schemas';

const mayBeEmpty = z.string().trim().max(300, 'Use at most 300 characters.');

export const saveClinic = authedAction(
  'settings.manage',
  z.object({
    clinicName: textSchema('Enter the name of the clinic.'),
    address: mayBeEmpty,
    phone: mayBeEmpty,
    registrationNo: optionalTextSchema,
    clinicGstin: optionalTextSchema,
    pharmacyName: textSchema('Enter the name of the pharmacy.'),
    drugLicenceNo: optionalTextSchema,
    pharmacyGstin: optionalTextSchema,
    ipdMedicinesExempt: checkboxSchema,
    receiptFooter: mayBeEmpty,
    uhidPrefix: z.string(),
  }),
  async ({ db, actor, input }) => {
    // The form has no boxes for the messages to patients and the summary texts.
    await updateSettings(db, actor, { ...(await getSettings(db, actor)), ...input });
    forgetPublicClinicName();
    refresh();
  }
);
