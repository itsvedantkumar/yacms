'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { authedAction } from '@/auth/action';
import { normalizeUsername } from '@/auth/password';
import { role } from '@/db/schema';
import { idSchema, textSchema } from '@/domain/form-schemas';
import { setStaffBilling } from '@/services/settings';
import {
  createUser,
  renameUser,
  resetPassword,
  setActive,
  setRole,
  setUserDoctor,
} from '@/services/users';
import { temporaryPassword } from './temporary-password';

const roleSchema = z.enum(role.enumValues, { error: 'Choose what this person does.' });
const nameSchema = textSchema('Enter the full name.');
/** From `DoctorSelect`, which sends nothing at all until a doctor is chosen. */
const doctorSchema = z.union([z.literal('').transform(() => null), idSchema]).optional();

/** The password is in the answer once, so no `refresh()` here. Only its hash is stored. */
export const addStaff = authedAction(
  'user.manage',
  z.object({
    fullName: nameSchema,
    username: textSchema('Enter a username.'),
    role: roleSchema,
    doctorId: doctorSchema,
  }),
  async ({ db, actor, input }) => {
    const password = temporaryPassword();
    await createUser(db, actor, { ...input, password });
    const username = normalizeUsername(input.username);
    return { data: { fullName: input.fullName, username, password } };
  }
);

/** As above. */
export const resetStaffPassword = authedAction(
  'user.manage',
  z.object({ userId: idSchema }),
  async ({ db, actor, input: { userId } }) => {
    const password = temporaryPassword();
    await resetPassword(db, actor, { userId, password });
    return { data: { password } };
  }
);

export const changeRole = authedAction(
  'user.manage',
  z.object({ userId: idSchema, role: roleSchema, doctorId: doctorSchema }),
  async ({ db, actor, input }) => {
    await setRole(db, actor, input);
    refresh();
  }
);

export const changeDoctor = authedAction(
  'user.manage',
  z.object({ userId: idSchema, doctorId: doctorSchema }),
  async ({ db, actor, input: { userId, doctorId = null } }) => {
    await setUserDoctor(db, actor, { userId, doctorId });
    refresh();
  }
);

export const changeName = authedAction(
  'user.manage',
  z.object({ userId: idSchema, fullName: nameSchema }),
  async ({ db, actor, input }) => {
    await renameUser(db, actor, input);
    refresh();
  }
);

export const changeStaffBilling = authedAction(
  'user.manage',
  z.object({ staffBilling: z.boolean() }),
  async ({ db, actor, input: { staffBilling } }) => {
    await setStaffBilling(db, actor, staffBilling);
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
