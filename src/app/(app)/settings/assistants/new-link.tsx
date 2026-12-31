'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { TextAreaField } from '@/components/field';
import { textAreaClass } from '@/components/input-class';

type Props = {
  message: string;
  personName: string;
  /** It also answers questions. */
  isExtended: boolean;
  onClose: () => void;
};

/** The message with the link in it. It cannot be shown again after this. */
export function NewLink({ message, personName, isExtended, onClose }: Props) {
  const [result, setResult] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setResult('Copied.');
    } catch {
      setResult('This browser does not allow copying. Select the message and copy it.');
    }
  }
  return (
    <div className="grid gap-5">
      <p>Copy this message and send it to the assistant. It is shown only this once.</p>
      <TextAreaField
        label="Message for the assistant"
        readOnly
        // As high as the message; `rows` is for browsers that cannot do that yet.
        rows={9}
        className={`${textAreaClass} field-sizing-content`}
        value={message}
        onFocus={(event) => event.currentTarget.select()}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="primary" icon="copy" onClick={copy}>
          Copy message
        </Button>
        <Button onClick={onClose}>Done</Button>
      </div>
      <p role="status" className="text-center text-quiet empty:hidden">
        {result}
      </p>
      <p className="text-small text-quiet">
        Whoever has this link can add to the app as {personName}
        {isExtended && " and read patients' names in it"}. It never makes bills or
        payments. Turn it off here if it gets lost.
      </p>
    </div>
  );
}
