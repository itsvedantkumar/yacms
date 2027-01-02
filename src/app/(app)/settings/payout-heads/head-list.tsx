'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import { Split } from '@/components/split';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import type { PayoutHead } from '@/services/payouts';
import { ActionButton } from '../action-button';
import { addPayoutHead, changePayoutHead, changePayoutHeadActive } from './actions';

const LINE = 'border-t border-line px-gutter';

export function HeadList({ heads }: { heads: PayoutHead[] }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const current = heads.filter(({ isActive }) => isActive);
  const removed = heads.filter(({ isActive }) => !isActive);
  return (
    <Split
      mode="aside"
      pane={
        <div data-first>
          <AddHead
            // A fresh form for the next one, ready while the list is still loading.
            key={added.length}
            lastAdded={added.at(-1)}
            onAdded={(name) => setAdded([...added, name])}
          />
        </div>
      }
    >
      <Panel isFlush title="Heads">
        {current.length === 0 ? (
          <div className="border-t border-line">
            <EmptyState title="No heads yet">
              Such as surgeon, anaesthetist or instrument rental.
            </EmptyState>
          </div>
        ) : (
          <>
            <p className="px-gutter pb-3.5 text-small text-quiet">
              What a payout split can name. What is left of a bill is the clinic&apos;s
              and needs no head.
            </p>
            <ul>
              {current.map((head) => (
                <li key={head.id} className={LINE}>
                  {openId === head.id ? (
                    <EditHead head={head} onClose={() => setOpenId(null)} />
                  ) : (
                    <HeadLine head={head} onEdit={() => setOpenId(head.id)} />
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      {removed.length > 0 && (
        <Panel isFlush title="Removed">
          <ul>
            {removed.map(({ id, name }) => (
              <li
                key={id}
                className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 ${LINE}`}
              >
                <span className="min-w-0 wrap-break-word">{name}</span>
                <ActionButton
                  action={changePayoutHeadActive}
                  input={{ headId: id, isActive: true }}
                >
                  Put back
                </ActionButton>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </Split>
  );
}

function HeadLine({
  head: { name, picksDoctor },
  onEdit,
}: {
  head: PayoutHead;
  onEdit: () => void;
}) {
  return (
    <div className="flex min-h-row items-center gap-4 py-1">
      <div className="min-w-0 flex-1 font-medium wrap-break-word">
        {name}
        {picksDoctor && (
          <span className="block text-small font-normal text-quiet">Picks a doctor</span>
        )}
      </div>
      <Button
        variant="quiet"
        onClick={onEdit}
        aria-label={`Change ${name}`}
        className="-mr-4"
      >
        Change
      </Button>
    </div>
  );
}

/** A whole list can be typed with Enter. */
function AddHead({
  lastAdded,
  onAdded,
}: {
  lastAdded?: string;
  onAdded: (name: string) => void;
}) {
  const form = useForm(addPayoutHead, {
    getInput: (element) => new FormData(element),
    onDone: (data) => onAdded(data!.name),
  });
  return (
    <Panel title="Add a head">
      <form onSubmit={form.onSubmit} className="space-y-5">
        <HeadFields errors={form.errors} />
        <FormError state={form.state} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="w-full stacked:md:w-40">
            <SubmitButton variant="secondary" isPending={form.isPending}>
              Add
            </SubmitButton>
          </div>
          <p role="status" className="min-w-0 font-medium wrap-break-word text-good">
            {lastAdded && `Added ${lastAdded}.`}
          </p>
        </div>
      </form>
    </Panel>
  );
}

function EditHead({ head, onClose }: { head: PayoutHead; onClose: () => void }) {
  const form = useForm(changePayoutHead, {
    getInput: (element) => {
      const input = new FormData(element);
      input.set('headId', String(head.id));
      return input;
    },
    onDone: onClose,
  });
  return (
    <form
      onSubmit={form.onSubmit}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="space-y-5 py-3"
    >
      <HeadFields head={head} errors={form.errors} />
      <FormError state={form.state} />
      <div className="grid gap-2 sm:grid-cols-3">
        <SubmitButton isPending={form.isPending}>Save</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
        <ActionButton
          action={changePayoutHeadActive}
          input={{ headId: head.id, isActive: false }}
          // Else it would be open again once it is put back.
          onDone={onClose}
        >
          Remove
        </ActionButton>
      </div>
    </form>
  );
}

function HeadFields({
  head,
  errors,
}: {
  head?: PayoutHead;
  errors: Record<string, string>;
}) {
  return (
    <>
      <TextField
        label="Name"
        name="name"
        autoFocus
        autoCapitalize="sentences"
        maxLength={40}
        defaultValue={head?.name}
        error={errors.name}
      />
      <TickBox
        label="Pick a doctor from the doctors list"
        name="picksDoctor"
        defaultChecked={head?.picksDoctor}
      />
    </>
  );
}
