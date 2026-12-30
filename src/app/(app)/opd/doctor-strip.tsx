import type { ReactNode } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Segments } from '@/components/segments';
import type { OpdDoctor } from '@/services/appointments';
import { changeDoctorAway } from './actions';
import { countBooked, patientsAre } from './booked';
import { opdHref } from './opd-href';
import { UndoAwayButton } from './undo-away-button';

type Props = {
  doctors: OpdDoctor[];
  chosen: OpdDoctor;
  date: string;
  isPast: boolean;
  /** The `DateFilter`. */
  children?: ReactNode;
};

/** The day, everyone who sits on it, and what can be done for the chosen one. */
export function DoctorStrip({ doctors, chosen, date, isPast, children }: Props) {
  return (
    <div className="grid grid-cols-1 gap-gap md:grid-cols-wide-auto">
      {children}
      {/* A row of its own, because many doctors can sit on one day. */}
      <div className="min-w-0 md:col-span-full md:row-start-2 md:justify-self-start">
        <Segments
          label="Doctors"
          current="true"
          selectOnPhone
          links={doctors.map((doctor) => ({
            href: opdHref({ date, doctor: doctor.id }),
            label: doctor.name,
            isCurrent: doctor.id === chosen.id,
            ...placesOf(doctor),
          }))}
        />
      </div>
      {!isPast && (
        <div className="justify-self-start md:col-start-2 md:row-start-1 md:self-end">
          <AwayAction doctor={chosen} date={date} />
        </div>
      )}
    </div>
  );
}

function placesOf({ isAway, sittings }: OpdDoctor) {
  const booked = countBooked(sittings);
  const limit = sittings.reduce((sum, { maxPatients }) => sum + maxPatients, 0);
  const word = isAway ? 'Away' : booked >= limit ? 'Full' : undefined;
  if (word) {
    return {
      end: <span className="font-medium text-warn">{word}</span>,
      endText: word.toLowerCase(),
    };
  }
  const endText = `${booked} of ${limit}`;
  return {
    end: (
      <>
        {endText}
        <span className="sr-only"> booked</span>
      </>
    ),
    endText,
  };
}

function AwayAction({ doctor, date }: { doctor: OpdDoctor; date: string }) {
  const { id: doctorId, name, isAway, sittings } = doctor;
  if (isAway) return <UndoAwayButton key={doctorId} doctorId={doctorId} date={date} />;
  const booked = countBooked(sittings);
  return (
    <ConfirmDialog
      key={doctorId}
      trigger="Mark doctor away"
      triggerVariant="secondary"
      title={`${name} is away?`}
      confirmLabel="Yes, doctor is away"
      action={changeDoctorAway}
      input={{ doctorId, date, isAway: true }}
    >
      <p>
        No more visits can be booked for this day.
        {booked > 0 &&
          ` ${patientsAre(booked)} already booked. The list shows whom to call and move to another day.`}
      </p>
    </ConfirmDialog>
  );
}
