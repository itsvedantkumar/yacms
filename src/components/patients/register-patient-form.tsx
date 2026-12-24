'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '../button';
import { FormError } from '../form-error';
import { Panel } from '../panel';
import { SubmitButton } from '../submit-button';
import { isTypingElsewhere } from '../use-early-input';
import { useForm } from '../use-form';
import { registerPatient } from './actions';
import { NEW_PATIENT, type PatientDraft, PatientFields } from './patient-fields';
import { type PatientHit, PatientLines } from './patient-hit';

type Props = {
  /** The new patient, or the one that turned out to be registered already. */
  onDone: (patient: PatientHit) => void;
  /** Already known, such as the name that was searched for. */
  initial?: Partial<PatientDraft>;
  /** Only the fields needed at the counter, for a dialog. */
  short?: boolean;
  /** Another button next to "Register patient". */
  children?: ReactNode;
};

/**
 * Registers a patient. When the phone number, or the name, sex and age are on file, it
 * first shows those patients, so that nobody is registered twice.
 */
export function RegisterPatientForm({ onDone, initial, short, children }: Props) {
  const [draft, setDraft] = useState<PatientDraft>({ ...NEW_PATIENT, ...initial });
  const [duplicates, setDuplicates] = useState<PatientHit[]>([]);
  const form = useForm(registerPatient, {
    getInput: () => ({ ...draft, isSurelyNew: duplicates.length > 0 }),
    onDone: (data) => {
      if (data?.patient) onDone(data.patient);
      else setDuplicates(data?.duplicates ?? []);
    },
  });

  // The name, or what comes after it when the name is already known.
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const inputs = [...ref.current!.querySelectorAll('input')];
    // Someone who typed before the page was ready is not moved away.
    if (isTypingElsewhere(ref.current)) return;
    if (inputs.some((input) => input.value !== input.defaultValue)) return;
    inputs.find((input) => input.type === 'radio' || !input.value)?.focus();
  }, []);

  // A dialog is a card already.
  const Box = short ? 'div' : Panel;
  return (
    <form ref={ref} onSubmit={form.onSubmit} className="space-y-5">
      {duplicates.length > 0 ? (
        <>
          <Box>
            <DuplicateList patients={duplicates} onPick={onDone} />
          </Box>
          <FormError state={form.state} />
          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            <SubmitButton variant="secondary" isPending={form.isPending}>
              No, register as new
            </SubmitButton>
            <Button onClick={() => setDuplicates([])}>Go back</Button>
          </div>
        </>
      ) : (
        <>
          <Box className="space-y-5">
            <PatientFields
              value={draft}
              onChange={setDraft}
              errors={form.errors}
              short={short}
            />
          </Box>
          <FormError state={form.state} />
          <div className={children ? 'grid gap-2 pt-1 sm:grid-cols-2' : ''}>
            <SubmitButton isPending={form.isPending} sticky={!short}>
              Register patient
            </SubmitButton>
            {children}
          </div>
        </>
      )}
    </form>
  );
}

function DuplicateList({
  patients,
  onPick,
}: {
  patients: PatientHit[];
  onPick: (patient: PatientHit) => void;
}) {
  return (
    <div role="group" aria-labelledby="duplicates">
      <p id="duplicates" className="font-semibold">
        Already registered? Pick one
      </p>
      <p className="mt-1 mb-3 text-small text-quiet">
        Same phone number, or same name, sex and about the same age.
      </p>
      <ul className="grid gap-2">
        {patients.map((patient, i) => (
          <li key={patient.id}>
            <button
              type="button"
              autoFocus={i === 0}
              onClick={() => onPick(patient)}
              className="w-full rounded-md border border-edge bg-surface px-3 py-2.5 text-left hover:border-accent hover:bg-tint"
            >
              <PatientLines patient={patient} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
