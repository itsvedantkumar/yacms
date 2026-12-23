'use client';

import { useState } from 'react';
import { LinkButton } from '@/components/button';
import { FormError } from '@/components/form-error';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import type { Visit } from '@/services/appointments';
import { moveThisVisit } from '../../actions';
import { DayAndSitting } from '../../new/day-and-sitting';
import { defaultSitting, type DoctorSittings, nextOpenSitting } from '../../new/sittings';
import { useRefreshAfterRefusal } from '../../use-refresh-after-refusal';

type Props = {
  appointmentId: number;
  today: string;
  from: Pick<Visit, 'date' | 'startTime'>;
  doctor: DoctorSittings;
};

/** Starts on the first free sitting after the one the patient cannot use. */
export function MoveForm({ appointmentId, today, from, doctor }: Props) {
  const [start] = useState(() => nextOpenSitting(doctor, from));
  const [date, setDate] = useState(start?.date ?? today);
  const [choice, setChoice] = useState(start?.id ?? null);
  const sitting = defaultSitting(doctor, date, choice);
  const form = useForm(moveThisVisit, {
    getInput: () => ({ appointmentId, sittingId: sitting?.id, date }),
  });
  useRefreshAfterRefusal(form.state);

  return (
    <form onSubmit={form.onSubmit} className="space-y-6">
      <DayAndSitting
        today={today}
        date={date}
        onDate={(next) => {
          setDate(next);
          setChoice(null);
        }}
        doctors={[doctor]}
        doctor={doctor}
        sittingId={sitting?.id ?? null}
        onSitting={setChoice}
        errors={form.errors}
      />
      {sitting && (
        <p className="font-semibold tabular-nums">New token: {sitting.nextToken}</p>
      )}
      <FormError state={form.state} />
      <div className="grid gap-2 sm:grid-cols-2">
        <SubmitButton isPending={form.isPending} sticky>
          Move visit
        </SubmitButton>
        <LinkButton href={`/opd?date=${from.date}`}>Go back</LinkButton>
      </div>
    </form>
  );
}
