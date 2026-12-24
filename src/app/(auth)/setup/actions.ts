'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { type ActionState, failedState, inputErrors } from '@/auth/action';
import { clientInfo } from '@/auth/client-info';
import { currentDevice, setDeviceCookie } from '@/auth/device';
import { setSessionCookie } from '@/auth/session';
import { getDb } from '@/db/client';
import { forgetPublicClinicName } from '@/services/clinic-name';
import { setUpClinic } from '@/services/setup';

/**
 * Without `authedAction`: there is nobody who could be signed in yet. Nothing here may
 * look at the fields before `setUpClinic` has checked the setup code.
 */
export async function setUp(
  _previous: ActionState,
  form: FormData
): Promise<ActionState> {
  try {
    const text = (name: string) => String(form.get(name) ?? '');
    const input = {
      setupCode: text('setupCode'),
      clinicName: text('clinicName'),
      pharmacyName: text('pharmacyName'),
      uhidPrefix: text('uhidPrefix'),
      fullName: text('fullName'),
      username: text('username'),
      password: text('password'),
    };
    const device = await currentDevice();
    const client = { ...(await clientInfo()), device };
    await setSessionCookie(await setUpClinic(await getDb(), input, client));
    await setDeviceCookie(device);
    forgetPublicClinicName();
  } catch (error) {
    if (error instanceof z.ZodError) return inputErrors(error);
    return failedState(error, 'setup');
  }
  redirect('/');
}
