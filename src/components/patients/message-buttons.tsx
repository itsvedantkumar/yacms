'use client';

import { useState } from 'react';
import type { ActionState } from '@/auth/action';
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
