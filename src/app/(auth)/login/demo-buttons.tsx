'use client';

import { useActionState } from 'react';
import type { ActionState } from '@/auth/action';
import type { Role } from '@/auth/permissions';
import { Button } from '@/components/button';
import { FormError } from '@/components/form-error';
import type { IconName } from '@/components/icon';
import { useIsHydrated } from '@/components/use-early-input';
import { sendAction } from '@/components/use-form';
import { demoSignIn } from './actions';

const PEOPLE: { role: Role; label: string; icon: IconName }[] = [
  { role: 'owner', label: 'Owner', icon: 'reports' },
  { role: 'front_desk', label: 'Front desk', icon: 'patients' },
  { role: 'doctor', label: 'Doctor', icon: 'opd' },
  { role: 'pharmacy', label: 'Pharmacy', icon: 'pharmacy' },
  { role: 'lab', label: 'Lab', icon: 'lab' },
];

const send = (previous: ActionState, form: FormData) =>
  sendAction(demoSignIn, form, previous);

/** Signs in to the public demo without a password. Starts with the title of the page. */
export function DemoButtons() {
  const [state, submit, isPending] = useActionState(send, { ok: false });
  const isHydrated = useIsHydrated();
  return (
    <form action={submit} className="space-y-4">
      <h1>Try the demo as</h1>
      <div className="grid grid-cols-2 gap-2">
        {PEOPLE.map(({ role, label, icon }) => (
          <Button
            key={role}
            type="submit"
            name="role"
            value={role}
            icon={icon}
            disabled={isPending || !isHydrated}
            aria-busy={isPending || undefined}
            // Five in two columns: the first one alone.
            className="first:col-span-2"
          >
            {label}
          </Button>
        ))}
      </div>
      <FormError state={state} />
    </form>
  );
}
