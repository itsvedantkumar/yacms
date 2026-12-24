'use client';

import { TextButton } from '@/components/button';
import { ChoiceCards } from '@/components/choice-cards';
import { SelectField } from '@/components/field';
import { formatTime } from '@/components/format';
import type { OpenSitting } from '@/services/appointments';
import { dayLabel } from '../day-label';
import type { DoctorSittings } from './sittings';

type Props = {
  today: string;
  date: string;
  onDate: (date: string) => void;
  doctors: DoctorSittings[];
  doctor?: DoctorSittings;
  sittingId: number | null;
  onSitting: (id: number) => void;
  errors: Record<string, string>;
};

export function DayAndSitting({
  today,
  date,
  onDate,
  doctors,
  doctor,
  sittingId,
  onSitting,
  errors,
}: Props) {
  const own = doctor?.sittings ?? doctors.flatMap(({ sittings }) => sittings);
  const hasOpen = own.some((sitting) => sitting.date === date && !sitting.closed);
  const noSitting =
    doctor && !hasOpen && errors.sittingId
      ? 'Choose a day with a free sitting.'
      : undefined;
  const days = [...new Set([today, date, ...own.map((sitting) => sitting.date)])].sort();
  return (
    <>
      <SelectField
        label="Date"
        value={date}
        onChange={(event) => onDate(event.target.value)}
        error={errors.date ?? noSitting}
      >
        {days.map((day) => {
          // For the chosen day the sittings below say it.
          const closed = doctor && day !== date && closedReason(doctor, day);
          return (
            <option key={day} value={day} disabled={Boolean(closed)}>
              {[dayLabel(day, today), closed].filter(Boolean).join(', ')}
            </option>
          );
        })}
      </SelectField>
      {doctor ? (
        <Sittings
          {...{ today, date, onDate, doctor, sittingId, onSitting }}
          error={sittingId === null && hasOpen ? errors.sittingId : undefined}
        />
      ) : (
        <p className="text-quiet">Choose the doctor to see the sittings.</p>
      )}
    </>
  );
}

function Sittings({
  today,
  date,
  onDate,
  doctor,
  sittingId,
  onSitting,
  error,
}: Omit<Props, 'doctors' | 'errors'> & { doctor: DoctorSittings; error?: string }) {
  const onDay = doctor.sittings.filter((sitting) => sitting.date === date);
  const isOpen = onDay.some((sitting) => !sitting.closed);
  const next = doctor.sittings.find((sitting) => sitting.date > date && !sitting.closed);
  return (
    <div className="space-y-2">
      {onDay.length > 0 ? (
        <ChoiceCards
          legend="Sitting"
          choices={onDay.map((sitting) => ({
            value: String(sitting.id),
            label: `${formatTime(sitting.startTime)} to ${formatTime(sitting.endTime)}`,
            end: placesText(sitting),
            disabled: sitting.closed !== null,
          }))}
          value={sittingId === null ? null : String(sittingId)}
          onChange={(id) => onSitting(Number(id))}
          error={error}
        />
      ) : (
        <p>
          {doctor.name} has no sitting {date === today ? 'today' : 'on this day'}.
        </p>
      )}
      {!isOpen &&
        (next ? (
          <TextButton className="text-left" onClick={() => onDate(next.date)}>
            Next free day: {dayLabel(next.date, today)}
          </TextButton>
        ) : (
          <p className="text-small text-quiet">No free day in the next 30 days.</p>
        ))}
    </div>
  );
}

function placesText({ closed, booked, maxPatients, isOver }: OpenSitting): string {
  if (closed === 'away') return 'Doctor away';
  if (closed === 'booked') return 'Already booked';
  if (closed === 'full') return `Full ${booked}/${maxPatients}`;
  const left = maxPatients - booked;
  if (isOver) return `Ended, ${left} left`;
  return left === 1 ? '1 place left' : `${left} places left`;
}

/** Why a day cannot be booked, for the list of dates. */
function closedReason({ sittings }: DoctorSittings, day: string): string | null {
  const onDay = sittings.filter((sitting) => sitting.date === day);
  if (onDay.length === 0) return 'no sitting';
  if (onDay.some((sitting) => !sitting.closed)) return null;
  if (onDay.some((sitting) => sitting.closed === 'full')) return 'full';
  return onDay.some((sitting) => sitting.closed === 'away')
    ? 'doctor away'
    : 'already booked';
}
