'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useIsHydrated } from '@/components/use-early-input';
import { useForm } from '@/components/use-form';
import { setLinkMore } from './actions';

type Props = {
  linkId: number;
  label: string;
  personName: string;
  isExtended: boolean;
  /** What it can do on top when allowed, in words. */
  more: string;
  seesDues: boolean;
};

/** Whether a link answers questions and changes visits. The tick changes only after a question. */
export function LinkMore(props: Props) {
  const { label, personName, isExtended } = props;
  const [isAsking, setIsAsking] = useState(false);
  const isHydrated = useIsHydrated();
  const close = () => setIsAsking(false);
  return (
    <>
      <TickBox
        label="Allowed"
        aria-label={`Allowed: ${label} of ${personName}`}
        checked={isExtended}
        disabled={!isHydrated}
        onChange={() => setIsAsking(true)}
      />
      {isAsking && (
        <Dialog
          title={isExtended ? `Stop ${label} from doing more?` : `Let ${label} do more?`}
          onClose={close}
        >
          <Question {...props} onClose={close} />
        </Dialog>
      )}
    </>
  );
}

function Question({
  linkId,
  isExtended,
  more,
  seesDues,
  onClose,
}: Props & { onClose: () => void }) {
  const form = useForm(setLinkMore, {
    getInput: () => ({ linkId, isExtended: !isExtended }),
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <p>
        {isExtended
          ? 'It stops at once. What it could add before stays.'
          : `It can then also do this: ${more}. Patients' names ${seesDues ? 'and what they owe ' : ''}go to the company behind this assistant, so first turn off training on your chats in its own settings. Afterwards tell the assistant to read its link again.`}
      </p>
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton
          variant={isExtended ? 'danger' : 'primary'}
          isPending={form.isPending}
        >
          {isExtended ? 'Stop it' : 'Allow'}
        </SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}
