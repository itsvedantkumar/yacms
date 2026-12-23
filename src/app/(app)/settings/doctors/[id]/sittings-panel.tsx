'use client';

import { useState } from 'react';
import { Button, TextButton } from '@/components/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { FieldError, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { formatTime } from '@/components/format';
import { Panel } from '@/components/panel';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import type { Sitting } from '@/services/doctors';
import { addWeeklySittings, changeSitting, deleteSitting } from '../actions';
import { WEEKDAYS } from '../weekdays';

type Row = Sitting & { upcomingVisits: number };

/** The weekly timetable. Adding and changing happen in the list itself. */
export function SittingsPanel({
  doctorId,
  sittings,
}: {
  doctorId: number;
  sittings: Row[];
}) {
  const [open, setOpen] = useState<number | 'new' | null>(
    sittings.length === 0 ? 'new' : null
  );
  const close = () => setOpen(null);
  return (
    <Panel title="Weekly sittings">
      {sittings.length === 0 && open !== 'new' && (
        <p className="text-quiet">No sittings yet, so nobody can book this doctor.</p>
      )}
      <ul className="divide-y divide-line">
        {sittings.map((sitting) => (
          <li key={sitting.id} className="py-3 first:pt-0">
            {open === sitting.id ? (
              <EditSitting sitting={sitting} onClose={close} />
            ) : (
              <SittingLine sitting={sitting} onEdit={() => setOpen(sitting.id)} />
            )}
          </li>
        ))}
      </ul>
      {open === 'new' ? (
        <div className={sittings.length > 0 ? 'border-t border-line pt-4' : ''}>
          <AddSittings doctorId={doctorId} onClose={close} />
        </div>
      ) : (
        <Button className="mt-3 w-full" onClick={() => setOpen('new')}>
          Add sitting
        </Button>
      )}
    </Panel>
  );
}

function dayOf({ weekday }: Sitting): string {
  return WEEKDAYS.find(({ value }) => value === weekday)!.long;
}

function SittingLine({ sitting, onEdit }: { sitting: Row; onEdit: () => void }) {
  const day = dayOf(sitting);
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="font-semibold">{day}</p>
        <p>
          {formatTime(sitting.startTime)} to {formatTime(sitting.endTime)}
        </p>
        <p className="text-small text-quiet">Up to {sitting.maxPatients} patients</p>
      </div>
      <TextButton
        onClick={onEdit}
        aria-label={`Change ${day}, ${formatTime(sitting.startTime)}`}
      >
        Change
      </TextButton>
    </div>
  );
}

function AddSittings({ doctorId, onClose }: { doctorId: number; onClose: () => void }) {
  const form = useForm(addWeeklySittings, {
    getInput: (element) => {
      const data = new FormData(element);
      return { ...hoursIn(data), doctorId, weekdays: data.getAll('weekdays') };
    },
    onDone: onClose,
  });
  return (
    <form onSubmit={form.onSubmit} className="space-y-5">
      <DayBoxes error={form.errors.weekdays} />
      <HourFields
        startTime="10:00"
        endTime="13:00"
        maxPatients={20}
        errors={form.errors}
      />
      <FormError state={form.state} />
      <div className="grid grid-cols-2 gap-2">
        <SubmitButton isPending={form.isPending}>Save sitting</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </div>
    </form>
  );
}

function EditSitting({ sitting, onClose }: { sitting: Row; onClose: () => void }) {
  const form = useForm(changeSitting, {
    getInput: (element) => ({
      ...hoursIn(new FormData(element)),
      sittingId: sitting.id,
    }),
    onDone: onClose,
  });
  const day = dayOf(sitting);
  const { upcomingVisits } = sitting;
  return (
    <form onSubmit={form.onSubmit} className="space-y-4">
      <p className="font-semibold">{day}</p>
      <HourFields
        startTime={sitting.startTime.slice(0, 5)}
        endTime={sitting.endTime.slice(0, 5)}
        maxPatients={sitting.maxPatients}
        errors={form.errors}
      />
      {upcomingVisits > 0 && (
        <p className="text-small text-quiet">
          {upcomingVisits === 1
            ? '1 visit is already booked and keeps its token. Tell the patient if the time changes.'
            : `${upcomingVisits} visits are already booked and keep their tokens. Tell the patients if the time changes.`}
        </p>
      )}
      <FormError state={form.state} />
      <div className="grid grid-cols-2 gap-2">
        <SubmitButton isPending={form.isPending}>Save sitting</SubmitButton>
        <Button onClick={onClose}>Go back</Button>
        <ConfirmDialog
          trigger="Remove sitting"
          triggerClassName="col-span-2"
          title={`Remove the ${day} sitting?`}
          confirmLabel="Remove sitting"
          action={deleteSitting}
          input={{ sittingId: sitting.id }}
        >
          <p>
            Nobody can book it any more.
            {upcomingVisits > 0 &&
              ` Visits already booked (${upcomingVisits}) stay on the OPD list.`}
          </p>
        </ConfirmDialog>
      </div>
    </form>
  );
}

function DayBoxes({ error }: { error?: string }) {
  return (
    <fieldset aria-invalid={error ? true : undefined} aria-describedby="days-error">
      <legend className="mb-2 font-semibold">Days</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
        {WEEKDAYS.map(({ value, short, long }, i) => (
          <label
            key={value}
            className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-edge px-2.5 has-checked:border-accent has-checked:bg-tint has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <input
              type="checkbox"
              name="weekdays"
              value={value}
              aria-label={long}
              autoFocus={i === 0}
              className="size-5 shrink-0 accent-accent focus-visible:outline-none"
            />
            {short}
          </label>
        ))}
      </div>
      <FieldError id="days-error">{error}</FieldError>
    </fieldset>
  );
}

type Hours = { startTime: string; endTime: string; maxPatients: number };

function HourFields({
  startTime,
  endTime,
  maxPatients,
  errors,
}: Hours & { errors: Record<string, string> }) {
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      <TextField
        label="From"
        name="startTime"
        type="time"
        defaultValue={startTime}
        error={errors.startTime}
      />
      <TextField
        label="To"
        name="endTime"
        type="time"
        defaultValue={endTime}
        error={errors.endTime}
      />
      <TextField
        label="Most patients"
        name="maxPatients"
        inputMode="numeric"
        maxLength={3}
        defaultValue={maxPatients}
        error={errors.maxPatients}
      />
    </div>
  );
}

function hoursIn(data: FormData) {
  return {
    startTime: String(data.get('startTime')),
    endTime: String(data.get('endTime')),
    maxPatients: String(data.get('maxPatients')),
  };
}
