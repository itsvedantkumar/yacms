'use client';

import { useRouter } from 'next/navigation';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { SelectField, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import { addLink } from './actions';
import { NewLink } from './new-link';

/** Someone a link can be made for. `role`, `canAdd` and `more` are the words to show. */
type Person = {
  id: number;
  fullName: string;
  role: string;
  canAdd: string;
  /** What the owner can allow on top. */
  more: string;
  canChangeVisits: boolean;
};
type Link = { message: string; personName: string; isExtended: boolean };

const OpenContext = createContext(() => {});

/**
 * Around the page, because the button is in the empty list first and then in the row above
 * the table: a window that belonged to the button could close with the only copy of the
 * link in it.
 */
export function AddLink({ people, children }: { people: Person[]; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [link, setLink] = useState<Link>();
  const router = useRouter();

  function close() {
    setIsOpen(false);
    setLink(undefined);
    // Not before: after an update this loads the page again, and the link is gone.
    if (link) router.refresh();
  }
  return (
    <OpenContext value={() => setIsOpen(true)}>
      {children}
      {isOpen && (
        <Dialog
          title={link ? 'Link is ready' : 'Add a link'}
          // Escape would lose the only copy of the link. "Done" closes it.
          onClose={link ? () => {} : close}
        >
          {link ? (
            <NewLink {...link} onClose={close} />
          ) : (
            <AddLinkForm people={people} onAdded={setLink} onClose={close} />
          )}
        </Dialog>
      )}
    </OpenContext>
  );
}

export function AddLinkButton() {
  return (
    <Button variant="primary" icon="add" onClick={useContext(OpenContext)}>
      Add a link
    </Button>
  );
}

function AddLinkForm({
  people,
  onAdded,
  onClose,
}: {
  people: Person[];
  onAdded: (link: Link) => void;
  onClose: () => void;
}) {
  const [person, setPerson] = useState(people[0]!);
  const [isExtended, setIsExtended] = useState(false);
  const form = useForm(addLink, {
    getInput: (element) => new FormData(element),
    onDone: (data) =>
      onAdded({ message: data!.message, personName: person.fullName, isExtended }),
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <SelectField
        label="For"
        name="userId"
        hint={`Can add: ${person.canAdd}.`}
        value={person.id}
        onChange={({ target }) => {
          setPerson(people.find(({ id }) => String(id) === target.value)!);
          // It was ticked for what the person before may see.
          setIsExtended(false);
        }}
        error={form.errors.userId}
      >
        {people.map(({ id, fullName, role }) => (
          <option key={id} value={id}>
            {fullName} ({role})
          </option>
        ))}
      </SelectField>
      <TextField
        label="Name of the assistant"
        name="label"
        hint="Shown in the log, such as Instinct or Claude."
        autoCapitalize="words"
        maxLength={40}
        error={form.errors.label}
      />
      <TickBox
        name="isExtended"
        label={
          person.canChangeVisits
            ? 'Also answers questions and changes visits'
            : 'Also answers questions'
        }
        hint={`Also: ${person.more}. Patients' names then go to the company behind the assistant.`}
        checked={isExtended}
        onChange={({ target }) => setIsExtended(target.checked)}
      />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={form.isPending}>Make the link</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
