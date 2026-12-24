'use client';

import { useState } from 'react';
import { TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Panel } from '@/components/panel';
import { SubmitButton } from '@/components/submit-button';
import { TickBox } from '@/components/tick-box';
import { useForm } from '@/components/use-form';
import type { ClinicDetails } from '@/services/settings';
import { SavedNote } from '../saved-note';
import { saveClinic } from './actions';

/** Two short boxes next to each other. */
const PAIR = 'grid items-start gap-x-3 gap-y-5 md:grid-cols-2';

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
      className="space-y-5"
    >
      <Panel title="Clinic" className="space-y-5">
        <TextField
          label="Clinic name"
          autoCapitalize="words"
          maxLength={100}
          {...field('clinicName')}
        />
        <TextField label="Address" optional maxLength={300} {...field('address')} />
        <div className={PAIR}>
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
        </div>
        <GstField
          label="Clinic GST number"
          hint="Leave empty if the clinic is not registered for GST. With a number, OPD, IPD and lab bills show GST."
          {...field('clinicGstin')}
        />
      </Panel>
      <Panel title="Pharmacy" className="space-y-5">
        <div className={PAIR}>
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
        </div>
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
        <div className={PAIR}>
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
      <FormError state={form.state} />
      <SavedNote isShown={isSaved} sticky />
      <SubmitButton isPending={form.isPending} sticky>
        Save clinic details
      </SubmitButton>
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
