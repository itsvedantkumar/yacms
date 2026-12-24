import Link from 'next/link';
import { ConfirmDialog } from '@/components/confirm-dialog';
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
};

/** Everyone who sits on this day, and at the end what can be done for the chosen one. */
export function DoctorStrip({ doctors, chosen, date, isPast }: Props) {
  return (
    <div className="-mx-gutter -mt-5 flex flex-col gap-2 border-b border-line px-gutter py-3 md:flex-row md:items-center md:justify-between md:gap-3">
      <nav
        aria-label="Doctors"
        className="grid min-w-0 grid-cols-2 gap-1 md:flex md:flex-wrap"
      >
        {doctors.map((doctor) => (
          <Link
            key={doctor.id}
            href={opdHref({ date, doctor: doctor.id })}
            aria-current={doctor.id === chosen.id ? 'true' : undefined}
            className="group min-w-0 rounded-md px-3 py-1.5 hover:bg-page aria-[current]:bg-tint"
          >
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="min-w-0 font-semibold wrap-break-word group-aria-[current]:text-accent">
                {doctor.name}
              </span>
              <Places doctor={doctor} />
            </span>
            <span className="block text-small wrap-break-word text-quiet">
              {doctor.speciality}
            </span>
          </Link>
        ))}
      </nav>
      {!isPast && <AwayAction doctor={chosen} date={date} />}
    </div>
  );
}

function Places({ doctor: { isAway, sittings } }: { doctor: OpdDoctor }) {
  if (isAway) return <span className="text-danger">Away</span>;
  const booked = countBooked(sittings);
  const limit = sittings.reduce((sum, { maxPatients }) => sum + maxPatients, 0);
  if (booked >= limit) return <span className="text-warn">Full</span>;
  return (
    <span className="text-quiet tabular-nums">
      <span aria-hidden>
        {booked}/{limit}
      </span>
      <span className="sr-only">
        {booked} of {limit} booked
      </span>
    </span>
  );
}

function AwayAction({ doctor, date }: { doctor: OpdDoctor; date: string }) {
  const { id: doctorId, name, isAway, sittings } = doctor;
  if (isAway) return <UndoAwayButton key={doctorId} doctorId={doctorId} date={date} />;
  const booked = countBooked(sittings);
  return (
    <ConfirmDialog
      key={doctorId}
      trigger="Mark doctor away"
      triggerVariant="quiet"
      triggerClassName="shrink-0 max-md:self-start md:-mr-3"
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
