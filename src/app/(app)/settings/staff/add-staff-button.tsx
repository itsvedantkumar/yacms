'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { Dialog, DialogButtons } from '@/components/dialog';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { addStaff } from './actions';
import { NewLogin } from './new-login';
import { ROLE_CHOICES } from './role-choices';

type Login = { username: string; password: string };

export function AddStaffButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [login, setLogin] = useState<Login>();

  function close() {
    setIsOpen(false);
    setLogin(undefined);
  }
  return (
    <>
      <Button variant="primary" onClick={() => setIsOpen(true)}>
        Add staff
      </Button>
      {isOpen && (
        <Dialog title={login ? 'Login is ready' : 'Add staff'} onClose={close}>
          {login ? (
            <NewLogin {...login} onClose={close} />
          ) : (
            <AddStaffForm onAdded={setLogin} onClose={close} />
          )}
        </Dialog>
      )}
    </>
  );
}

function AddStaffForm({
  onAdded,
  onClose,
}: {
  onAdded: (login: Login | undefined) => void;
  onClose: () => void;
}) {
  const [fullName, setFullName] = useState('');
  const [typedUsername, setTypedUsername] = useState<string>();
  const form = useForm(addStaff, {
    getInput: (element) => new FormData(element),
    onDone: onAdded,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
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
        defaultValue="front_desk"
        error={form.errors.role}
      />
      <FormError state={form.state} />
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
