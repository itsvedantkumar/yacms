'use client';

import { useState } from 'react';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import { SubmitButton } from '@/components/submit-button';
import { useForm } from '@/components/use-form';
import type { ClinicDetails } from '@/services/settings';
import { SavedNote } from '../saved-note';
import { saveClinic } from './actions';

export function ClinicForm({ settings }: { settings: ClinicDetails }) {
  const [isSaved, setIsSaved] = useState(false);
  const form = useForm(saveClinic, {
    getInput: (element) => new FormData(element),
    onDone: () => setIsSaved(true),
  });
  const field = (name: Exclude<keyof ClinicDetails, 'ipdMedicinesExempt'>) => ({
    name,
    defaultValue: settings[name] ?? '',
    error: form.errors[name],
  });
  return (
    <form
      onSubmit={form.onSubmit}
      onChange={() => setIsSaved(false)}
      className="grid items-start gap-4 md:grid-cols-2 md:gap-5"
    >
      <Panel title="Clinic" className="space-y-5">
        <TextField
          label="Clinic name"
          autoCapitalize="words"
          maxLength={100}
          {...field('clinicName')}
        />
        <TextField label="Address" optional maxLength={300} {...field('address')} />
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
        <GstField
          label="Clinic GST number"
          hint="Leave empty if the clinic is not registered for GST. With a number, OPD, IPD and lab bills show GST."
          {...field('clinicGstin')}
        />
      </Panel>
      <Panel title="Pharmacy" className="space-y-5">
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
        <GstField
          label="Pharmacy GST number"
          hint="With a number, pharmacy bills become tax invoices and show GST."
          {...field('pharmacyGstin')}
        />
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="ipdMedicinesExempt"
            defaultChecked={settings.ipdMedicinesExempt}
            className="mt-0.5 size-5 shrink-0 accent-accent"
          />
          <span>No GST on medicines for admitted patients</span>
        </label>
      </Panel>
      <Panel title="Receipts and patient IDs" className="space-y-5 md:col-span-2">
        <div className="grid gap-5 md:grid-cols-2">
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
        </div>
      </Panel>
      <div className="space-y-3 md:col-start-2">
        <FormError state={form.state} />
        <SavedNote isShown={isSaved} sticky />
        <SubmitButton isPending={form.isPending} sticky>
          Save clinic details
        </SubmitButton>
      </div>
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
