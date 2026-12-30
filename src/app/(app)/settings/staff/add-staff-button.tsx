'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import type { Role } from '@/auth/permissions';
import { Button } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { Dialog, DialogButtons } from '@/components/dialog';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { addStaff } from './actions';
import { type DoctorOption, DoctorSelect } from './doctor-select';
import { type Clinic, type Login, NewLogin } from './new-login';
import { ROLE_CHOICES } from './role-choices';

/** `doctors` are those without a login. */
export function AddStaffButton({
  doctors,
  clinic,
}: {
  doctors: DoctorOption[];
  clinic: Clinic;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [login, setLogin] = useState<Login>();
  const router = useRouter();

  function close() {
    setIsOpen(false);
    setLogin(undefined);
    // Not before: after an update this loads the page again, and the password is gone.
    if (login) router.refresh();
  }
  return (
    <>
      <Button variant="primary" icon="add" onClick={() => setIsOpen(true)}>
        Add staff
      </Button>
      {isOpen && (
        <Dialog title={login ? 'Login is ready' : 'Add staff'} onClose={close}>
          {login ? (
            <NewLogin clinic={clinic} login={login} onClose={close} />
          ) : (
            <AddStaffForm doctors={doctors} onAdded={setLogin} onClose={close} />
          )}
        </Dialog>
      )}
    </>
  );
}

function AddStaffForm({
  doctors,
  onAdded,
  onClose,
}: {
  doctors: DoctorOption[];
  onAdded: (login: Login | undefined) => void;
  onClose: () => void;
}) {
  const [fullName, setFullName] = useState('');
  const [typedUsername, setTypedUsername] = useState<string>();
  const [role, setRole] = useState<Role>('front_desk');
  const [sentRole, setSentRole] = useState<Role>();
  // What was wrong for a doctor may be right for an owner.
  const isAnswered = role === sentRole;
  const form = useForm(addStaff, {
    getInput: (element) => new FormData(element),
    onDone: onAdded,
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    setSentRole(role);
    form.onSubmit(event);
  }
  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <TextField
        label="Full name"
        name="fullName"
        autoCapitalize="words"
        maxLength={100}
        value={fullName}
        onChange={(event) => setFullName(event.target.value)}
        error={form.errors.fullName}
      />
      <TextField
        label="Username"
        name="username"
        hint="For signing in. You can change this suggestion."
        autoCapitalize="none"
        spellCheck={false}
        maxLength={30}
        value={typedUsername ?? suggestUsername(fullName)}
        onChange={(event) => setTypedUsername(event.target.value)}
        error={form.errors.username}
      />
      <ChoiceCards
        legend="Works as"
        name="role"
        choices={ROLE_CHOICES}
        value={role}
        onChange={setRole}
        error={form.errors.role}
      />
      {(role === 'doctor' || role === 'owner') && (
        <DoctorSelect
          // Starts again: whom a doctor works as is not whom an owner signs for.
          key={role}
          role={role}
          doctors={doctors}
          defaultValue=""
          error={isAnswered ? form.errors.doctorId : undefined}
        />
      )}
      {isAnswered && <FormError state={form.state} />}
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Add staff</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}

/** The first name, or the whole name when that is too short: "Om Rao" is `omrao`. */
function suggestUsername(fullName: string): string {
  const words = fullName
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .split(' ');
  const first = words[0]!;
  return (first.length < 3 ? words.join('') : first).slice(0, 30);
}
