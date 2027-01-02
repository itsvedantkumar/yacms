'use client';

import { useState } from 'react';
import { FieldGrid, TextAreaField, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import { DEFAULT_REVIEW, DEFAULT_WELCOME } from '@/domain/messages';
import type { ClinicDetails } from '@/services/settings';
import { SavedNote } from '../saved-note';
import { saveClinic } from './actions';

export function ClinicForm({ settings }: { settings: ClinicDetails }) {
  const [isSaved, setIsSaved] = useState(false);
  const form = useForm(saveClinic, {
    getInput: (element) => new FormData(element),
    onDone: () => setIsSaved(true),
  });
  const field = (
    name: Exclude<keyof ClinicDetails, 'ipdMedicinesExempt'>,
    whenEmpty = ''
  ) => ({
    name,
    defaultValue: settings[name] ?? whenEmpty,
    error: form.errors[name],
  });
  return (
    <form
      onSubmit={form.onSubmit}
      onChange={() => setIsSaved(false)}
      className="page-blocks"
    >
      <Panel title="Clinic" className="space-y-5">
        <TextField
          label="Clinic name"
          autoCapitalize="words"
          maxLength={100}
          {...field('clinicName')}
        />
        <TextField label="Address" optional maxLength={300} {...field('address')} />
        <FieldGrid>
          <TextField
            label="Phone number"
            optional
            type="tel"
            maxLength={50}
            {...field('phone')}
          />
          <TextField
            label="Clinic registration number"
            optional
            maxLength={100}
            {...field('registrationNo')}
          />
        </FieldGrid>
        <GstField
          label="Clinic GST number"
          hint="Leave empty if the clinic is not registered for GST. With a number, OPD, IPD and lab bills show GST."
          {...field('clinicGstin')}
        />
      </Panel>
      <Panel title="Pharmacy" className="space-y-5">
        <FieldGrid>
          <TextField
            label="Pharmacy name"
            autoCapitalize="words"
            maxLength={100}
            {...field('pharmacyName')}
          />
          <TextField
            label="Drug licence number"
            optional
            maxLength={100}
            {...field('drugLicenceNo')}
          />
        </FieldGrid>
        <GstField
          label="Pharmacy GST number"
          hint="With a number, pharmacy bills become tax invoices and show GST."
          {...field('pharmacyGstin')}
        />
        <TickBox
          label="No GST on medicines for admitted patients"
          name="ipdMedicinesExempt"
          defaultChecked={settings.ipdMedicinesExempt}
        />
      </Panel>
      <Panel title="Receipts and patient IDs">
        <FieldGrid>
          <TextField
            label="Line at the end of every receipt"
            optional
            maxLength={300}
            {...field('receiptFooter')}
          />
          <TextField
            label="Letters before the patient ID"
            hint="2 to 5 letters, for new patients only. IDs already given stay the same."
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={5}
            className="uppercase"
            {...field('uhidPrefix')}
          />
        </FieldGrid>
      </Panel>
      <Panel title="Messages to patients" className="space-y-5">
        <TextField
          label="Google review link"
          optional
          hint='From Google Business Profile, "Ask for reviews". Without it, nobody is asked for a review.'
          placeholder="https://"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={300}
          {...field('reviewUrl')}
        />
        <TextAreaField
          label="Welcome message"
          hint="{name}, {patient_id}, {clinic} and {phone} are filled in for each patient. Leave it empty for the built-in text."
          placeholder={DEFAULT_WELCOME}
          rows={4}
          maxLength={600}
          {...field('welcomeMessage', DEFAULT_WELCOME)}
        />
        <TextAreaField
          label="Review request"
          hint="{name}, {clinic} and {link}, the link above, are filled in for each patient. Leave it empty for the built-in text."
          placeholder={DEFAULT_REVIEW}
          rows={4}
          maxLength={600}
          {...field('reviewMessage', DEFAULT_REVIEW)}
        />
      </Panel>
      <Panel title="Discharge summary" className="space-y-5">
        <p className="text-quiet">
          New summaries start with this text. The doctor changes it for each patient.
        </p>
        <TextAreaField
          label="Diagnosis starts with"
          optional
          maxLength={4000}
          {...field('summaryDiagnosisText')}
        />
        <TextAreaField
          label="Treatment given starts with"
          optional
          maxLength={4000}
          {...field('summaryTreatmentText')}
        />
        <TextAreaField
          label="Follow-up starts with"
          optional
          maxLength={4000}
          {...field('summaryFollowUpText')}
        />
      </Panel>
      <FormError state={form.state} />
      <SubmitButton isPending={form.isPending} sticky>
        Save clinic details
      </SubmitButton>
      <SavedNote isShown={isSaved} sticky />
    </form>
  );
}

type GstFieldProps = {
  label: string;
  hint: string;
  name: string;
  defaultValue: string;
  error?: string;
};

function GstField(props: GstFieldProps) {
  return (
    <TextField
      optional
      autoCapitalize="characters"
      spellCheck={false}
      maxLength={20}
      className="uppercase"
      {...props}
    />
  );
}
