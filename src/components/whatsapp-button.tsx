'use client';

import { type ComponentProps, useTransition } from 'react';
import type { ActionState } from '@/auth/action';
import { Button } from './button';

type Answer = ActionState<{ whatsappUrl: string | null }>;
type Props = Omit<ComponentProps<typeof Button>, 'disabled' | 'onClick'> & {
  /** Asks the server where to go, with `sendAction`. */
  getAddress: () => Promise<Answer>;
  /** Shows what the server says, such as why it cannot be sent. */
  onAnswer: (answer: Answer) => void;
};

/** Opens WhatsApp in a tab of its own, with the text typed in. A person sends it there. */
export function WhatsAppButton({ getAddress, onAnswer, ...button }: Props) {
  const [isPending, startTransition] = useTransition();

  function open() {
    // Opened within the click, or the browser blocks it as a pop-up.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    startTransition(async () => {
      let url: string | null | undefined;
      try {
        const answer = await getAddress();
        onAnswer(answer);
        url = answer.data?.whatsappUrl;
      } finally {
        // Also when the login has ended, which throws to move this page to the sign-in.
        if (!url) tab?.close();
      }
      if (url) (tab ?? window).location.href = url;
    });
  }
  return <Button disabled={isPending} onClick={open} {...button} />;
}
