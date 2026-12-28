'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import type { Role } from '@/auth/permissions';
import { Button } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { rowLinkClass } from '@/components/data-table';
import { Dialog, DialogButtons } from '@/components/dialog';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { ActionButton } from '../action-button';
import {
  changeAccess,
  changeDoctor,
  changeName,
  changeRole,
  resetStaffPassword,
} from './actions';
import { type DoctorOption, DoctorSelect } from './doctor-select';
import { type Clinic, NewLogin } from './new-login';
import { ROLE_CHOICES } from './role-choices';

type User = {
  id: number;
  fullName: string;
  username: string;
  role: Role;
  doctorId: number | null;
  isActive: boolean;
};
type Props = {
  user: User;
  /** Whoever reads the list: nobody takes the own role or access away. */
  isSelf: boolean;
  /** Those without a login, and the one of this login. */
  doctors: DoctorOption[];
  clinic: Clinic;
};

/** The name in the list. It opens everything that can be done with this login. */
export function StaffMember({ user, isSelf, doctors, clinic }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [password, setPassword] = useState<string>();
  const router = useRouter();

  function close() {
    setIsOpen(false);
    setPassword(undefined);
    // Not before: after an update this loads the page again, and the password is gone.
    if (password) router.refresh();
  }
  return (
    <>
      <button
        type="button"
        className={`${rowLinkClass} text-left`}
        onClick={() => setIsOpen(true)}
      >
        {isSelf ? `${user.fullName} (you)` : user.fullName}
      </button>
      {isOpen && (
        <Dialog
          title={password ? 'New password is ready' : user.fullName}
          onClose={close}
        >
          {password ? (
            <NewLogin clinic={clinic} login={{ ...user, password }} onClose={close} />
          ) : user.isActive ? (
            <div className="divide-y divide-line *:py-5 *:first:pt-0 *:last:pb-0">
              {/* First what has no text box: that would open the keyboard of a phone. */}
              <WorkForm user={user} isSelf={isSelf} doctors={doctors} onDone={close} />
              <NameForm user={user} onDone={close} />
              {!isSelf && <ResetForm user={user} onDone={setPassword} />}
              <DialogButtons>
                {!isSelf && <RemoveAccess user={user} />}
                <Button className={isSelf ? 'sm:col-span-full' : ''} onClick={close}>
                  Go back
                </Button>
              </DialogButtons>
            </div>
          ) : (
            <div className="space-y-5">
              <p>This person cannot sign in.</p>
              <DialogButtons>
                <ActionButton
                  action={changeAccess}
                  input={{ userId: user.id, isActive: true }}
                  onDone={close}
                >
                  Give access back
                </ActionButton>
                <Button onClick={close}>Go back</Button>
              </DialogButtons>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}

function NameForm({ user, onDone }: { user: User; onDone: () => void }) {
  const [fullName, setFullName] = useState(user.fullName);
  const form = useForm(changeName, {
    getInput: () => ({ userId: user.id, fullName }),
    onDone,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-4">
      <TextField
        label="Name"
        autoCapitalize="words"
        maxLength={100}
        value={fullName}
        onChange={(event) => setFullName(event.target.value)}
        error={form.errors.fullName}
      />
      <FormError state={form.state} />
      {fullName !== user.fullName && (
        <SubmitButton isPending={form.isPending}>Save name</SubmitButton>
      )}
    </form>
  );
}

function WorkForm({
  user,
  isSelf,
  doctors,
  onDone,
}: Omit<Props, 'clinic'> & { onDone: () => void }) {
  const savedDoctor = user.doctorId?.toString() ?? '';
  const [role, setRole] = useState(user.role);
  const [doctorId, setDoctorId] = useState(savedDoctor);
  const [sentRole, setSentRole] = useState<Role>();
  // What was wrong for a doctor may be right for an owner.
  const isAnswered = role === sentRole;
  const isNewRole = role !== user.role;
  const signs = role === 'doctor' || role === 'owner';
  const form = useForm<FormData, undefined>(isNewRole ? changeRole : changeDoctor, {
    getInput: (element) => new FormData(element),
    onDone,
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    setSentRole(role);
    form.onSubmit(event);
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="userId" value={user.id} />
      {!isSelf && (
        <ChoiceCards
          legend="Works as"
          name="role"
          choices={ROLE_CHOICES}
          value={role}
          onChange={setRole}
        />
      )}
      {signs && (
        <DoctorSelect
          role={role}
          doctors={doctors}
          value={doctorId}
          onChange={(event) => setDoctorId(event.target.value)}
          error={isAnswered ? form.errors.doctorId : undefined}
        />
      )}
      {isAnswered && <FormError state={form.state} />}
      {(isNewRole || (signs && doctorId !== savedDoctor)) && (
        <SubmitButton isPending={form.isPending}>
          {isNewRole ? 'Save role' : 'Save doctor'}
        </SubmitButton>
      )}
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
    <form onSubmit={form.onSubmit} className="space-y-3">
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
    <ConfirmDialog
      trigger="Remove access"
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
  );
}
