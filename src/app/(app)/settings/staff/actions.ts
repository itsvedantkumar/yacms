'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { normalizeUsername } from '@/auth/password';
import { role } from '@/db/schema';
import { idSchema } from '@/domain/form-schemas';
import { createUser, resetPassword, setActive, setRole } from '@/services/users';
import { textSchema } from '../form-schemas';
import { temporaryPassword } from './temporary-password';

const roleSchema = z.enum(role.enumValues, { error: 'Choose what this person does.' });

/** The password is in the answer once. Only its hash is stored. */
export const addStaff = authedAction(
  'user.manage',
  z.object({
    fullName: textSchema('Enter the full name.'),
    username: textSchema('Enter a username.'),
    role: roleSchema,
  }),
  async ({ db, actor, input }) => {
    const password = temporaryPassword();
    await createUser(db, actor, { ...input, password });
    refresh();
    return { data: { username: normalizeUsername(input.username), password } };
  }
);

export const resetStaffPassword = authedAction(
  'user.manage',
  z.object({ userId: idSchema }),
  async ({ db, actor, input: { userId } }) => {
    const password = temporaryPassword();
    await resetPassword(db, actor, { userId, password });
    refresh();
    return { data: { password } };
  }
);

export const changeRole = authedAction(
  'user.manage',
  z.object({ userId: idSchema, role: roleSchema }),
  async ({ db, actor, input }) => {
    await setRole(db, actor, input);
    refresh();
  }
);

export const changeAccess = authedAction(
  'user.manage',
  z.object({ userId: idSchema, isActive: z.boolean() }),
  async ({ db, actor, input }) => {
    await setActive(db, actor, input);
    refresh();
  }
);
