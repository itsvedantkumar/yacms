'use client';

import { useState } from 'react';
import { Button, LinkButton } from '@/components/button';
import { TextAreaField } from '@/components/field';
import { whatsAppUrl } from '@/domain/messages';

/** What someone needs besides the login: whose app it is, and where it is. */
export type Clinic = { name: string; signInUrl: string };
export type Login = { fullName: string; username: string; password: string };

type Props = { clinic: Clinic; login: Login; onClose: () => void };
type Step = { text: string; value?: string; hint?: string };

/** The login to pass on, with the way to the app. It cannot be shown again after this. */
export function NewLogin({ clinic, login, onClose }: Props) {
  const [copied, setCopied] = useState<'yes' | 'refused'>();
  const steps: Step[] = [
    { text: 'Open ', value: clinic.signInUrl },
    { text: 'Username: ', value: login.username },
    {
      text: 'Temporary password: ',
      value: login.password,
      hint: 'Type it exactly, with the two dashes.',
    },
    {
      text: 'The app then asks you to choose your own password, at least 10 characters.',
    },
  ];
  const message = [
    `${clinic.name}: your login`,
    ...steps.map(({ text, value = '' }, i) => `${i + 1}. ${text}${value}`),
  ].join('\n');

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied('yes');
    } catch {
      setCopied('refused');
    }
  }
  return (
    <div className="space-y-4">
      <p className="wrap-break-word">Send this to {login.fullName}:</p>
      <ol className="list-decimal space-y-3 rounded-lg border border-line bg-page py-4 pr-4 pl-9 marker:text-quiet">
        {steps.map(({ text, value, hint }) => (
          <li key={text} className="pl-1">
            {text}
            {value && (
              <strong className="block text-title font-semibold wrap-anywhere">
                {value}
              </strong>
            )}
            {hint && <span className="block text-small text-quiet">{hint}</span>}
          </li>
        ))}
      </ol>
      {copied === 'refused' && (
        <TextAreaField
          label="Copy this text"
          hint="This browser did not copy it by itself. The text is selected: copy it by hand."
          rows={7}
          readOnly
          autoFocus
          value={message}
          onFocus={(event) => event.target.select()}
        />
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          variant="primary"
          // The button that led here is gone, and the focus with it.
          autoFocus
          icon={copied === 'yes' ? 'check' : undefined}
          onClick={copy}
        >
          {copied === 'yes' ? 'Copied' : 'Copy the steps'}
        </Button>
        <LinkButton href={whatsAppUrl(null, message)} target="_blank" rel="noreferrer">
          Send on WhatsApp
        </LinkButton>
        <Button className="sm:col-span-2" onClick={onClose}>
          Done
        </Button>
      </div>
      <p role="status" className="sr-only">
        {copied === 'yes' && 'Copied.'}
      </p>
      <p className="text-small text-quiet">
        Shown only this once. If it is lost, make a new password from the staff list.
      </p>
    </div>
  );
}
