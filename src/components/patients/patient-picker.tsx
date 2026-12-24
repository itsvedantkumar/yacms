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

/** Finds a patient, or registers a new one without leaving the screen. */
export function PatientPicker({ value, onChange, error, autoFocus }: Props) {
  const [typed, setTyped] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  // The box and the "Change" button replace each other; the focus moves along.
  const [wasChanged, setWasChanged] = useState(false);
  const changeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (value && wasChanged) changeRef.current?.focus();
  }, [value, wasChanged]);

  function change(patient: PatientHit | null) {
    setWasChanged(true);
    setIsRegistering(false);
    setTyped('');
    onChange(patient);
  }

  if (value) {
    return (
      <div role="group" aria-label="Patient">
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
    <div className="space-y-1">
      <SearchBox<PatientHit>
        label="Patient"
        placeholder="Name, phone or patient ID"
        url="/api/patients/search"
        itemKey={(patient) => patient.id}
        renderItem={(patient) => <PatientLines patient={patient} />}
        onPick={change}
        onType={setTyped}
        emptyText="No patient found."
        error={error}
        autoFocus={autoFocus || wasChanged}
      />
      <Button className="w-full" onClick={() => setIsRegistering(true)}>
        Register new patient
      </Button>
      {isRegistering && (
        <Dialog title="Register new patient" onClose={() => setIsRegistering(false)}>
          <RegisterPatientForm short initial={startWith(typed.trim())} onDone={change}>
            <Button onClick={() => setIsRegistering(false)}>Go back</Button>
          </RegisterPatientForm>
        </Dialog>
      )}
    </div>
  );
}
