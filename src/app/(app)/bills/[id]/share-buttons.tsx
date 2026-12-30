'use client';

import { useState, useTransition } from 'react';
import type { ActionState } from '@/auth/action';
import { Button } from '@/components/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { TextField } from '@/components/field';
import { sendAction } from '@/components/use-form';
import { WhatsAppButton } from '@/components/whatsapp-button';
import { shareBill, turnOffLinks } from './actions';

/** A link with a hint about it, or only a message about what went wrong. */
type Shown = { url?: string; message?: string };

export function ShareButtons({
  billId,
  hasPhone,
  wasShared = false,
}: {
  billId: number;
  hasPhone: boolean;
  /** Someone can open this bill through a link already. */
  wasShared?: boolean;
}) {
  const [shown, setShown] = useState<Shown>({});
  const [isShared, setIsShared] = useState(wasShared);
  const [isPending, startTransition] = useTransition();

  function copyLink() {
    const shared = sendAction(shareBill, { billId });
    const copied = copyText(shared.then(({ data }) => data!.url));
    startTransition(async () => {
      const { data, message } = await shared;
      if (!data) return setShown({ message });
      setIsShared(true);
      const hint = (await copied) ? 'Link copied.' : 'Copy this link.';
      setShown({ url: data.url, message: `${hint} It works for 30 days.` });
    });
  }

  async function turnOff(previous: ActionState, input: { billId: number }) {
    const answer = await turnOffLinks(previous, input);
    if (answer.ok) {
      setIsShared(false);
      setShown({ message: 'The links to this bill no longer work.' });
    }
    return answer;
  }

  return (
    <>
      {hasPhone && (
        <WhatsAppButton
          getAddress={() => sendAction(shareBill, { billId })}
          onAnswer={({ ok, message }) => {
            if (ok) setIsShared(true);
            setShown({ message });
          }}
        >
          Send bill on WhatsApp
        </WhatsAppButton>
      )}
      <Button
        disabled={isPending}
        onClick={copyLink}
        className={hasPhone ? '' : 'col-span-full'}
      >
        Copy link
      </Button>
      <div
        role="status"
        className="col-span-full basis-full text-small text-quiet empty:hidden"
      >
        {shown.url ? (
          <TextField
            label="Link to this receipt"
            hint={shown.message}
            readOnly
            value={shown.url}
            onFocus={(event) => event.target.select()}
          />
        ) : (
          shown.message
        )}
      </div>
      {isShared && (
        <ConfirmDialog
          trigger="Turn off links"
          triggerClassName="col-span-full"
          title="Turn off the links to this bill?"
          confirmLabel="Turn off links"
          action={turnOff}
          input={{ billId }}
        >
          <p>
            Every link sent or copied for this bill stops working at once. You can send a
            new one afterwards.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** Safari copies only within the click, so it gets the text as a promise. */
async function copyText(text: Promise<string>): Promise<boolean> {
  try {
    const blob = text.then((value) => new Blob([value], { type: 'text/plain' }));
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    return true;
  } catch {
    return false;
  }
}
