'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { idSchema, requestIdSchema } from '@/domain/form-schemas';
import { PAGE_BYTES, PHOTOS_PER_PRESCRIPTION } from '@/domain/photo-limits';
import { addPrescription, countPrescriptionPhotos } from '@/services/photos';

/** Whoever may open the patient may add one; only the owner removes a photo. */
export const savePrescription = authedAction(
  'patient.read',
  z.object({
    requestId: requestIdSchema,
    patientId: idSchema,
    writtenOn: z.string(),
    pages: z
      .array(z.file().max(PAGE_BYTES, 'This photo is too large.'))
      .min(1, 'Add a photo.')
      .max(PHOTOS_PER_PRESCRIPTION, `At most ${PHOTOS_PER_PRESCRIPTION} pages.`),
  }),
  async ({ db, actor, input }) => {
    const pages: Buffer[] = [];
    for (const page of input.pages) pages.push(Buffer.from(await page.arrayBuffer()));
    await addPrescription(db, actor, { ...input, pages });
    refresh();
  }
);

/** For a laptop that waits for the photo from a phone. */
export const countPrescriptions = authedAction(
  'patient.read',
  z.object({ patientId: idSchema }),
  async ({ db, actor, input }) => ({
    data: { photos: await countPrescriptionPhotos(db, actor, input.patientId) },
  })
);
