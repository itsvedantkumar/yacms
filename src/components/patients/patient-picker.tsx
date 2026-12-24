'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, TextButton } from '../button';
import { Dialog } from '../dialog';
import { SearchBox } from '../search-box';
import { type PatientHit, PatientLines } from './patient-hit';
import { RegisterPatientForm } from './register-patient-form';
import { startWith } from './start-with';

type Props = {
  value: PatientHit | null;
  onChange: (patient: PatientHit | null) => void;
  /** `form.errors.patientId` */
  error?: string;
  autoFocus?: boolean;
};

/** The first field that can be used below this part of a form; of radio buttons, the chosen one. */
function fieldAfter(part: HTMLElement): HTMLElement | undefined {
  const fields = part
    .closest('form')!
    .querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      'input, select, textarea'
    );
  const after = [...fields].filter(
    (field) =>
      part.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING &&
      !field.disabled &&
      // Some choices are cards on a laptop and a list on a phone; one of the two is hidden.
      field.getClientRects().length > 0
  );
  const next = after[0];
  if (next?.type !== 'radio') return next;
  const chosen = after.find(
    (field) => field.name === next.name && (field as HTMLInputElement).checked
  );
  return chosen ?? next;
}

/** Finds a patient, or registers a new one without leaving the screen. */
export function PatientPicker({ value, onChange, error, autoFocus }: Props) {
  const [typed, setTyped] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  // The box and the patient replace each other, and the focus moves along: to the next
  // field, not to "Change", where Enter would take the patient out again.
  const [wasChanged, setWasChanged] = useState(false);
  const chosenRef = useRef<HTMLDivElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!value || !wasChanged) return;
    (fieldAfter(chosenRef.current!) ?? changeRef.current!).focus();
  }, [value, wasChanged]);

  function change(patient: PatientHit | null) {
    setWasChanged(true);
    setIsRegistering(false);
    setTyped('');
    onChange(patient);
  }

  if (value) {
    return (
      <div ref={chosenRef} role="group" aria-label="Patient">
        <p className="mb-1.5 text-small font-medium">Patient</p>
        <div className="flex items-center justify-between gap-3">
          <PatientLines patient={value} />
          <TextButton ref={changeRef} onClick={() => change(null)}>
            Change
          </TextButton>
        </div>
      </div>
    );
  }
  return (
    <>
      <SearchBox<PatientHit>
        label="Patient"
        placeholder="Name, phone or patient ID"
        url="/api/patients/search"
        itemKey={(patient) => patient.id}
        renderItem={(patient) => <PatientLines patient={patient} />}
        onPick={change}
        onType={setTyped}
        emptyText="No patient found."
        action={
          <Button onClick={() => setIsRegistering(true)}>Register new patient</Button>
        }
        error={error}
        autoFocus={autoFocus || wasChanged}
      />
      {isRegistering && (
        <Dialog title="Register new patient" onClose={() => setIsRegistering(false)}>
          <RegisterPatientForm short initial={startWith(typed.trim())} onDone={change}>
            <Button onClick={() => setIsRegistering(false)}>Go back</Button>
          </RegisterPatientForm>
        </Dialog>
      )}
    </>
  );
}
