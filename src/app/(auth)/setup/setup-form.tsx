'use client';

import { useState } from 'react';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { PasswordField } from '@/components/password-field';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import { clinicConfig } from '../../../../clinic.config';
import { setUp } from './actions';

export function SetupForm() {
  const [clinicName, setClinicName] = useState('');
  const [typedPharmacyName, setTypedPharmacyName] = useState<string | null>(null);
  const [prefix, setPrefix] = useState(clinicConfig.uhidPrefix);
  // As `FormData`, whose content `next dev` does not write to its log.
  const form = useForm(setUp, { getInput: (element) => new FormData(element) });
  const { errors } = form;
  const suggestedPharmacyName = clinicName.trim() && `${clinicName.trim()} Pharmacy`;
  return (
    <form method="post" onSubmit={form.onSubmit} className="space-y-5">
      <TextField
        name="setupCode"
        label="Setup code"
        hint="The SETUP_CODE you made up on Vercel."
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
        error={errors.setupCode}
      />

      <h2 className="mb-3 border-t border-line pt-5">Clinic</h2>
      <TextField
        name="clinicName"
        label="Clinic name"
        autoCapitalize="words"
        maxLength={100}
        value={clinicName}
        onChange={(event) => setClinicName(event.target.value)}
        error={errors.clinicName}
      />
      <TextField
        name="pharmacyName"
        label="Pharmacy name"
        hint="Printed on the pharmacy’s bills."
        autoCapitalize="words"
        maxLength={100}
        value={typedPharmacyName ?? suggestedPharmacyName}
        onChange={(event) => setTypedPharmacyName(event.target.value)}
        error={errors.pharmacyName}
      />
      <TextField
        name="uhidPrefix"
        label="Patient ID letters"
        hint={`Starts every patient ID: ${prefix.trim().toUpperCase()}-000001`}
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={5}
        className="uppercase"
        value={prefix}
        onChange={(event) => setPrefix(event.target.value)}
        error={errors.uhidPrefix}
      />

      <h2 className="mb-3 border-t border-line pt-5">Your login</h2>
      <TextField
        name="fullName"
        label="Your name"
        autoCapitalize="words"
        autoComplete="name"
        maxLength={100}
        error={errors.fullName}
      />
      <TextField
        name="username"
        label="Username"
        hint="You type this to sign in."
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={30}
        defaultValue="owner"
        error={errors.username}
      />
      <PasswordField
        name="password"
        label="Password"
        hint="At least 10 characters, without your username in it."
        autoComplete="new-password"
        error={errors.password}
      />
      <FormError state={form.state} />
      <SubmitButton isPending={form.isPending} pendingLabel="Setting up…">
        Set up the clinic
      </SubmitButton>
    </form>
  );
}
