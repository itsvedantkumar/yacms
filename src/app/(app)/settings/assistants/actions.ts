'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { connectMessage } from '@/assistant/instructions';
import { authedAction } from '@/auth/action';
import { idSchema, textSchema } from '@/domain/form-schemas';
import { createAssistantLink, revokeAssistantLink } from '@/services/assistant-links';
import { getClinicName } from '@/services/clinic-name';

/**
 * The link is in the answer once, inside the message, so no `refresh()` here. Only its
 * hash is stored.
 */
export const addLink = authedAction(
  'user.manage',
  z.object({
    userId: idSchema,
    label: textSchema('Enter a name for the assistant.', 40),
  }),
  async ({ db, actor, input }) => {
    const clinicName = await getClinicName(db);
    const { url } = await createAssistantLink(db, actor, input);
    return { data: { message: connectMessage(url, clinicName) } };
  }
);

export const turnOffLink = authedAction(
  'user.manage',
  z.object({ linkId: idSchema }),
  async ({ db, actor, input }) => {
    await revokeAssistantLink(db, actor, input);
    refresh();
  }
);
