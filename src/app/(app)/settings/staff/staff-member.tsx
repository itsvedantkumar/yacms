'use client';

import { useState } from 'react';
import type { Role } from '@/auth/permissions';
import { ChoiceCards } from '@/components/choice-cards';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { rowLinkClass } from '@/components/data-table';
import { Dialog } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { ActionButton } from '../action-button';
import { changeAccess, changeRole, resetStaffPassword } from './actions';
import { NewLogin } from './new-login';
import { ROLE_CHOICES } from './role-choices';

type User = {
  id: number;
  fullName: string;
  username: string;
  role: Role;
  isActive: boolean;
};

/** The name in the list. It opens everything that can be done with this login. */
export function StaffMember({ user }: { user: User }) {
  const [isOpen, setIsOpen] = useState(false);
  const [password, setPassword] = useState<string>();

  function close() {
    setIsOpen(false);
    setPassword(undefined);
  }
  return (
    <>
      <button
        type="button"
        className={`${rowLinkClass} text-left`}
        onClick={() => setIsOpen(true)}
      >
        {user.fullName}
      </button>
      {isOpen && (
        <Dialog
          title={password ? 'New password is ready' : user.fullName}
          onClose={close}
        >
          {password ? (
            <NewLogin username={user.username} password={password} onClose={close} />
          ) : user.isActive ? (
            <div className="divide-y divide-line">
              <RoleForm user={user} onDone={close} />
              <ResetForm user={user} onDone={setPassword} />
              <RemoveAccess user={user} />
            </div>
          ) : (
            <div className="grid gap-4">
              <p>This person cannot sign in.</p>
              <ActionButton
                action={changeAccess}
                input={{ userId: user.id, isActive: true }}
                onDone={close}
              >
                Give access back
              </ActionButton>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}

function RoleForm({ user, onDone }: { user: User; onDone: () => void }) {
  const [role, setRole] = useState(user.role);
  const form = useForm(changeRole, {
    getInput: () => ({ userId: user.id, role }),
    onDone,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-4 pb-5">
      <ChoiceCards
        legend="Works as"
        choices={ROLE_CHOICES}
        value={role}
        onChange={setRole}
      />
      <FormError state={form.state} />
      {role !== user.role && <SubmitButton isPending={form.isPending}>Save</SubmitButton>}
    </form>
  );
}

function ResetForm({
  user,
  onDone,
}: {
  user: User;
  onDone: (password: string | undefined) => void;
}) {
  const form = useForm(resetStaffPassword, {
    getInput: () => ({ userId: user.id }),
    onDone: (data) => onDone(data?.password),
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-3 py-5">
      <p>
        Forgot the password, or locked out? The old password stops working and you get a
        temporary one to pass on.
      </p>
      <FormError state={form.state} />
      <SubmitButton variant="secondary" isPending={form.isPending}>
        Make a new password
      </SubmitButton>
    </form>
  );
}

function RemoveAccess({ user }: { user: User }) {
  return (
    <div className="pt-5">
      <ConfirmDialog
        trigger="Remove access"
        triggerClassName="w-full"
        title={`Remove access for ${user.fullName}?`}
        confirmLabel="Remove access"
        action={changeAccess}
        input={{ userId: user.id, isActive: false }}
      >
        <p>
          This person is signed out at once and cannot sign in again. The bills they made
          stay. You can give access back later.
        </p>
      </ConfirmDialog>
    </div>
  );
}
