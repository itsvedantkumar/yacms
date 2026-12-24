'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/button';
import { TextField } from '@/components/field';
import { sendAction } from '@/components/use-form';
import { shareBill } from './actions';

/** A link with a hint about it, or only a message about what went wrong. */
type Shown = { url?: string; message?: string };

export function ShareButtons({
  billId,
  hasPhone,
}: {
  billId: number;
  hasPhone: boolean;
}) {
  const [shown, setShown] = useState<Shown>({});
  const [isPending, startTransition] = useTransition();

  function sendOnWhatsApp() {
    // Opened within the click, or the browser blocks it as a pop-up.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    startTransition(async () => {
      const { data, message } = await sendAction(shareBill, { billId });
      setShown({ message });
      if (data?.whatsappUrl) (tab ?? window).location.href = data.whatsappUrl;
      else tab?.close();
    });
  }

  function copyLink() {
    const shared = sendAction(shareBill, { billId });
    const copied = copyText(shared.then(({ data }) => data!.url));
    startTransition(async () => {
      const { data, message } = await shared;
      if (!data) return setShown({ message });
      const hint = (await copied) ? 'Link copied.' : 'Copy this link.';
      setShown({ url: data.url, message: `${hint} It works for 30 days.` });
    });
  }

  return (
    <>
      {hasPhone && (
        <Button disabled={isPending} onClick={sendOnWhatsApp}>
          Send on WhatsApp
        </Button>
      )}
      <Button disabled={isPending} onClick={copyLink}>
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
