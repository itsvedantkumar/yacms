'use client';

import { useState } from 'react';
import { Button } from '@/components/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DialogButtons } from '@/components/dialog';
import { EmptyState } from '@/components/empty-state';
import { FieldError, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { formatTime } from '@/components/format';
import { Panel } from '@/components/panel';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import { WEEKDAYS } from '@/domain/sittings';
import type { Sitting } from '@/services/doctors';
import { addWeeklySittings, changeSitting, deleteSitting } from '../actions';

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
    <Panel
      isFlush
      title="Weekly sittings"
      actions={
        open !== 'new' && (
          <Button icon="add" onClick={() => setOpen('new')}>
            Add sitting
          </Button>
        )
      }
    >
      {open === 'new' && (
        <div className="px-gutter pb-gutter">
          <AddSittings doctorId={doctorId} onClose={close} />
        </div>
      )}
      {sittings.length === 0 && open !== 'new' && (
        <EmptyState title="No sittings yet">Nobody can book this doctor.</EmptyState>
      )}
      {sittings.length > 0 && (
        <ul>
          {sittings.map((sitting) => (
            <li key={sitting.id} className="border-t border-line px-gutter py-1">
              {open === sitting.id ? (
                <EditSitting sitting={sitting} onClose={close} />
              ) : (
                <SittingLine sitting={sitting} onEdit={() => setOpen(sitting.id)} />
              )}
            </li>
          ))}
        </ul>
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
    <div className="flex min-h-11.5 items-center justify-between gap-4">
      <div className="grid min-w-0 flex-1 gap-x-4 md:grid-cols-3">
        <p className="font-medium">{day}</p>
        <p className="tabular-nums">
          {formatTime(sitting.startTime)} to {formatTime(sitting.endTime)}
        </p>
        <p className="text-quiet tabular-nums">Up to {sitting.maxPatients} patients</p>
      </div>
      <Button
        variant="quiet"
        onClick={onEdit}
        aria-label={`Change ${day}, ${formatTime(sitting.startTime)}`}
        className="-mr-4"
      >
        Change
      </Button>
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
      <DialogButtons>
        <SaveSitting isPending={form.isPending} />
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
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
    <form onSubmit={form.onSubmit} className="space-y-4 py-3">
      <p className="font-medium">{day}</p>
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
      <div className="grid gap-2 pt-1 sm:grid-cols-3">
        <SaveSitting isPending={form.isPending} />
        <Button onClick={onClose}>Go back</Button>
        <ConfirmDialog
          trigger="Remove sitting"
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

/** The main button of the page is "Save details", below. */
const SaveSitting = ({ isPending }: { isPending: boolean }) => (
  <SubmitButton variant="secondary" isPending={isPending}>
    Save sitting
  </SubmitButton>
);

function DayBoxes({ error }: { error?: string }) {
  return (
    <fieldset aria-invalid={error ? true : undefined} aria-describedby="days-error">
      <legend className="mb-1.5 text-small font-medium">Days</legend>
      <div className="grid grid-cols-chips gap-1.5">
        {WEEKDAYS.map(({ value, short, long }, i) => (
          <TickBox
            key={value}
            label={short}
            name="weekdays"
            value={value}
            aria-label={long}
            autoFocus={i === 0}
          />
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
    <div className="grid grid-cols-2 items-start gap-x-3 gap-y-5 md:grid-cols-3">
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
