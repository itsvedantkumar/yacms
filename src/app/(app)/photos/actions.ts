'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { removePhoto } from '@/services/photos';

export const removePhotoAction = authedAction(
  'photo.remove',
  z.object({ photoId: z.uuid() }),
  async ({ db, actor, input }) => {
    await removePhoto(db, actor, input.photoId);
    refresh();
  }
);
