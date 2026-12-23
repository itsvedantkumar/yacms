'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/button';
import { FieldError } from '@/components/field';
import { sendAction } from '@/components/use-form';
import { changeDoctorAway } from './actions';

export function UndoAwayButton({ doctorId, date }: { doctorId: number; date: string }) {
  const [message, setMessage] = useState<string>();
  const [isPending, startTransition] = useTransition();
  return (
    <div>
      <Button
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            const input = { doctorId, date, isAway: false };
            setMessage((await sendAction(changeDoctorAway, input)).message);
          })
        }
      >
        Undo, doctor is here
      </Button>
      <FieldError>{message}</FieldError>
    </div>
  );
}
