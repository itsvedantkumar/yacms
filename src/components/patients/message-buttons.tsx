'use client';

import { useState } from 'react';
import type { ActionState } from '@/auth/action';
import { Button } from '../button';
import { Dialog } from '../dialog';
import { SquareCode } from '../square-code';
import { sendAction } from '../use-form';
import { WhatsAppButton } from '../whatsapp-button';
import { askForReview, welcomePatient } from './actions';

/** For whom `mayWelcome` allows it. */
export function WelcomeButton({
  patientId,
  className,
}: {
  patientId: number;
  className?: string;
}) {
  return (
    <MessageButton
      className={className}
      label="Send welcome on WhatsApp"
      getAddress={() => sendAction(welcomePatient, { patientId })}
    />
  );
}

/** For a visit with `canAskReview`. */
export function ReviewButton({ visitId }: { visitId: number }) {
  return (
    <MessageButton
      className="basis-full"
      label="Ask for a Google review"
      getAddress={() => sendAction(askForReview, { visitId })}
    />
  );
}

/** The saved review link for the patient's own phone. Showing it records nothing. */
export function ReviewCodeButton({ code }: { code: { size: number; path: string } }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button className="basis-full" onClick={() => setIsOpen(true)}>
        Show review code
      </Button>
      {isOpen && (
        <Dialog
          title="Scan to write a Google review"
          isNarrow
          onClose={() => setIsOpen(false)}
        >
          <SquareCode
            code={code}
            label="Code for a Google review"
            className="mx-auto size-64 max-w-full"
          />
          <p className="mt-4 text-center text-quiet">
            The patient points a phone&apos;s camera at this code.
          </p>
        </Dialog>
      )}
    </>
  );
}

/**
 * It stays after it was pressed, for when WhatsApp did not open, until the page is opened
 * again. What the server says stands below it and makes it no wider.
 */
function MessageButton({
  label,
  className = '',
  getAddress,
}: {
  label: string;
  className?: string;
  getAddress: () => Promise<ActionState<{ whatsappUrl: string }>>;
}) {
  const [message, setMessage] = useState<string>();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <WhatsAppButton
        getAddress={getAddress}
        onAnswer={(answer) => setMessage(answer.message)}
      >
        {label}
      </WhatsAppButton>
      <p
        role="status"
        className="w-0 min-w-full text-small text-quiet tabular-nums empty:hidden"
      >
        {message}
      </p>
    </div>
  );
}
