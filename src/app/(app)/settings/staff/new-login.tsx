'use client';

import { useState } from 'react';
import { Button } from '@/components/button';

type Props = { username: string; password: string; onClose: () => void };

/** The temporary password. It cannot be shown again after this. */
export function NewLogin({ username, password, onClose }: Props) {
  const [message, setMessage] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Username: ${username}\nPassword: ${password}`);
      setMessage('Copied.');
    } catch {
      setMessage('This browser does not allow copying. Write it down.');
    }
  }
  return (
    <div className="grid gap-5">
      <dl className="grid grid-cols-auto-wide items-baseline gap-x-4 gap-y-2 rounded-lg border border-line bg-page p-4">
        <dt className="text-quiet">Username</dt>
        <dd className="text-title font-semibold wrap-break-word">{username}</dd>
        <dt className="text-quiet">Password</dt>
        <dd className="text-title font-semibold wrap-break-word">{password}</dd>
      </dl>
      <p>
        Copy it now, it is shown only this once. At the first sign-in a new password must
        be chosen.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="primary" onClick={copy}>
          Copy login
        </Button>
        <Button onClick={onClose}>Done</Button>
      </div>
      <p role="status" className="text-center text-quiet empty:hidden">
        {message}
      </p>
    </div>
  );
}
